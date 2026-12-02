#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import pc from 'picocolors';
import { parseCli } from './cli.js';
import { promptForConfig, type ProjectConfig } from './prompts.js';
import { generateHonoProject } from './generators/hono.js';
import { generateExpressProject } from './generators/express.js';
import { generateLambdaProject } from './generators/lambda.js';
import { generateEventBridgeProject } from './generators/eventbridge.js';
import { generateWorkersProject } from './generators/workers.js';
import { logger } from './utils/logger.js';
import { pathExists, isEmpty, copyAgentSkill } from './utils/files.js';
import { assertValidProjectName } from './utils/projectName.js';

async function main() {
  try {
    // Parse CLI arguments
    const cliOptions = parseCli();
    if (cliOptions.exitEarly) {
      return;
    }

    console.log();
    console.log(pc.bold(pc.cyan('create-kotodayori')));
    console.log(pc.dim('Scaffolding tool for Kotodayori webhook handlers'));
    console.log();

    // Get full configuration (prompting for missing values)
    const configInput: Partial<ProjectConfig> = {};
    if (cliOptions.projectName) {
      assertValidProjectName(cliOptions.projectName);
      configInput.projectName = cliOptions.projectName;
    }
    if (cliOptions.framework) configInput.framework = cliOptions.framework;
    if (cliOptions.packageManager) configInput.packageManager = cliOptions.packageManager;
    if (cliOptions.skipInstall !== undefined) configInput.shouldInstall = !cliOptions.skipInstall;
    if (cliOptions.agentSkills !== undefined) configInput.agentSkills = cliOptions.agentSkills;

    const config = await promptForConfig(configInput);

    assertValidProjectName(config.projectName);

    // Determine target directory
    const targetDir = path.resolve(process.cwd(), config.projectName);

    // Check if directory exists and is not empty
    if (await pathExists(targetDir)) {
      const empty = await isEmpty(targetDir);
      if (!empty) {
        logger.error(
          `Directory "${config.projectName}" already exists and is not empty.`
        );
        process.exit(1);
      }
    } else {
      // Create directory if it doesn't exist
      await fs.mkdir(targetDir, { recursive: true });
    }

    // Generate project based on framework
    switch (config.framework) {
      case 'hono':
        await generateHonoProject({
          projectName: config.projectName,
          targetDir,
          packageManager: config.packageManager,
          shouldInstall: config.shouldInstall,
        });
        break;
      case 'express':
        await generateExpressProject({
          projectName: config.projectName,
          targetDir,
          packageManager: config.packageManager,
          shouldInstall: config.shouldInstall,
        });
        break;
      case 'lambda':
        await generateLambdaProject({
          projectName: config.projectName,
          targetDir,
          packageManager: config.packageManager,
          shouldInstall: config.shouldInstall,
        });
        break;
      case 'eventbridge':
        await generateEventBridgeProject({
          projectName: config.projectName,
          targetDir,
          packageManager: config.packageManager,
          shouldInstall: config.shouldInstall,
        });
        break;
      case 'workers':
        await generateWorkersProject({
          projectName: config.projectName,
          targetDir,
          packageManager: config.packageManager,
          shouldInstall: config.shouldInstall,
        });
        break;
      default: {
        const _exhaustive: never = config.framework;
        logger.error(`Framework "${String(_exhaustive)}" is not supported.`);
        process.exit(1);
      }
    }

    // Optionally add the kotodayori-webhooks agent skill for AI coding agents.
    if (config.agentSkills.length > 0) {
      const written = await copyAgentSkill(targetDir, config.agentSkills);
      for (const file of written) {
        logger.success(`Added agent skill: ${file}`);
      }
    }
  } catch (error) {
    console.log();
    logger.error(
      error instanceof Error ? error.message : 'An unexpected error occurred'
    );
    process.exit(1);
  }
}

main();
