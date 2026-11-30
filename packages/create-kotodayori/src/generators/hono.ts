import { generateProject, type ProjectGeneratorOptions } from './project.js';

export type HonoGeneratorOptions = ProjectGeneratorOptions;

export async function generateHonoProject(options: HonoGeneratorOptions): Promise<void> {
  const { packageManager } = options;

  await generateProject({
    ...options,
    title: 'Creating Kotodayori + Hono project...',
    templateName: 'hono',
    nextSteps: {
      steps: [
        {
          label: 'Set up environment variables:',
          command: 'cp .env.example .env',
          note: 'Then edit .env with your Stripe API keys',
        },
        {
          label: 'Start the development server:',
          command: `${packageManager} run dev`,
        },
        {
          label: 'Test webhooks with Stripe CLI:',
          command: 'stripe listen --forward-to localhost:3000/webhook',
          note: 'stripe trigger payment_intent.succeeded',
        },
      ],
    },
  });
}