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
          label: 'Create template.yaml from the README, then deploy:',
          command: 'sam deploy --guided',
          note: 'Associate the Stripe partner event source first. The project does not include template.yaml.',
        },
        {
          label: 'Configure Stripe → EventBridge integration:',
          command: 'https://stripe.com/docs/event-destinations/eventbridge',
        },
      ],
    },
  });
}