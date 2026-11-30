import path from 'node:path';
import pc from 'picocolors';
import { copyTemplate } from '../utils/files.js';
import { installDependencies, type PackageManager } from '../utils/install.js';
import { logger } from '../utils/logger.js';
import { DOCS_URL } from '../cli.js';

export interface ProjectGeneratorOptions {
  projectName: string;
  targetDir: string;
  packageManager: PackageManager;
  shouldInstall: boolean;
}

export interface ProjectNextStepsOptions {
  /** Lines printed after the numbered "Navigate" step (install, env, dev/build, deploy, etc.) */
  steps: Array<{
    label: string;
    command: string;
    note?: string;
  }>;
}

export async function generateProject(
  options: ProjectGeneratorOptions & {
    title: string;
    templateName: string;
    nextSteps: ProjectNextStepsOptions;
  }
): Promise<void> {
  const { projectName, targetDir, packageManager, shouldInstall, title, templateName, nextSteps } =
    options;

  logger.title(title);

  logger.info('Copying template files...');
  await copyTemplate(templateName, targetDir, {
    PROJECT_NAME: projectName,
    PACKAGE_MANAGER: packageManager,
  });

  logger.success('Template files created');

  if (shouldInstall) {
    await installDependencies(targetDir, packageManager);
  } else {
    logger.warn('Skipped dependency installation');
  }

  console.log();
  logger.success('Project created successfully! 🎉');
  console.log();

  const cdCommand =
    targetDir !== process.cwd()
      ? `  cd ${path.relative(process.cwd(), targetDir)}\n`
      : '';

  console.log(pc.bold('Next steps:'));
  console.log();
  console.log(pc.dim('  1. Navigate to your project:'));
  if (cdCommand) {
    console.log(pc.cyan(cdCommand));
  }

  let stepNumber = 2;
  if (!shouldInstall) {
    console.log(pc.dim('  2. Install dependencies:'));
    console.log(pc.cyan(`  ${packageManager} install\n`));
    stepNumber = 3;
  }

  for (const step of nextSteps.steps) {
    console.log(pc.dim(`  ${stepNumber}. ${step.label}`));
    console.log(pc.cyan(`  ${step.command}`));
    if (step.note) {
      console.log(pc.dim(`     ${step.note}\n`));
    } else {
      console.log();
    }
    stepNumber += 1;
  }

  console.log(pc.dim('📚 Documentation:'));
  console.log(pc.cyan(`  ${DOCS_URL}`));
  console.log();
}