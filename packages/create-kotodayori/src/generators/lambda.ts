import { generateProject, type ProjectGeneratorOptions } from './project.js';

export type LambdaGeneratorOptions = ProjectGeneratorOptions;

export async function generateLambdaProject(options: LambdaGeneratorOptions): Promise<void> {
  const { packageManager } = options;

  await generateProject({
    ...options,
    title: 'Creating Kotodayori + AWS Lambda project...',
    templateName: 'lambda',
    nextSteps: {
      steps: [
        {
          label: 'Set up environment variables:',
          command: 'cp .env.example .env',
          note: 'Then add STRIPE_API_KEY and STRIPE_WEBHOOK_SECRET',
        },
        {
          label: 'Build the handler:',
          command: `${packageManager} run build`,
        },
        {
          label: 'Create template.yaml from the README, then deploy:',
          command: 'sam deploy --guided',
          note: 'The project does not include template.yaml. The README sketch uses dist/index.handler.',
        },
      ],
    },
  });
}