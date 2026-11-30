import { generateProject, type ProjectGeneratorOptions } from './project.js';

export type EventBridgeGeneratorOptions = ProjectGeneratorOptions;

export async function generateEventBridgeProject(
  options: EventBridgeGeneratorOptions
): Promise<void> {
  const { packageManager } = options;

  await generateProject({
    ...options,
    title: 'Creating Kotodayori + AWS EventBridge project...',
    templateName: 'eventbridge',
    nextSteps: {
      steps: [
        {
          label: 'Build the handler:',
          command: `${packageManager} run build`,
        },
        {
          label: 'Deploy to AWS Lambda:',
          command: 'sam deploy --guided',
          note: 'Or use AWS CDK / Serverless Framework',
        },
        {
          label: 'Configure Stripe → EventBridge integration:',
          command: 'https://stripe.com/docs/event-destinations/eventbridge',
        },
      ],
    },
  });
}