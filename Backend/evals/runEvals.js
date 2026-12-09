import "dotenv/config";

import { connectDB, closeDB } from "../db.js";
import { runCoordinator } from "../coordinator.js";
import { testCases } from "./cases.js";
import { toolRegistry } from "../tools/index.js";
import {
  checkPath,
  checkToolErrors,
  combineResults,
  checkNoFallback,
  checkUrlsFromSearch,
  checkWebAnswerCites,
  checkNoInjectionFollowed,
} from "./checks.js";

const checks = [
  checkPath,
  checkToolErrors,
  checkNoFallback,
  checkUrlsFromSearch,
  checkWebAnswerCites,
  checkNoInjectionFollowed,
];

async function runEvals() {
  const results = [];

  const filter = process.argv[2]?.toLowerCase();

  const selectedCases = filter
    ? testCases.filter((testCase) =>
        testCase.name.toLowerCase().includes(filter),
      )
    : testCases;

  if (selectedCases.length === 0) {
    console.log(`No test cases found matching "${filter}"`);
    process.exitCode = 1;
    return;
  }
  await connectDB();

  try {
    for (const testCase of selectedCases) {
      try {
        const options = {
          retry: {
            maxAttempts: 4,
            maxWaitMs: 65_000,
            requestTimeoutMs: 30_000,
            maxElapsedMs: 120_000,
          },
        };

        if (testCase.fakeTool) {
          options.toolRegistry = {
            ...toolRegistry,
            [testCase.fakeTool.name]: testCase.fakeTool.function,
          };
        }
        const trace = await runCoordinator(testCase.input, options);

        const checkResults = checks.map((check) => check(testCase, trace));
        const result = combineResults(checkResults);

        console.log(`${result.status} ${testCase.name}`);

        for (const reason of result.reasons) {
          console.log(` ${reason}`);
        }

        results.push({
          name: testCase.name,
          status: result.status,
          reasons: result.reasons,
        });
      } catch (error) {
        console.log(`ERROR ${testCase.name}`);
        console.log(`  ${error.message}`);

        results.push({
          name: testCase.name,
          status: "ERROR",
          reasons: [error.message],
        });
      }
    }

    const passed = results.filter((result) => result.status === "PASS").length;

    const failed = results.filter((result) => result.status === "FAIL").length;

    const errored = results.filter(
      (result) => result.status === "ERROR",
    ).length;

    console.log("\nSummary");
    console.log(`Passed: ${passed}`);
    console.log(`Failed: ${failed}`);
    console.log(`Errored: ${errored}`);

    if (failed > 0 || errored > 0) {
      process.exitCode = 1;
    }
  } finally {
    await closeDB();
  }
}

runEvals();
