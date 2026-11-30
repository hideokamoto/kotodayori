import { generateProject, type ProjectGeneratorOptions } from './project.js';

export type WorkersGeneratorOptions = ProjectGeneratorOptions;

export async function generateWorkersProject(options: WorkersGeneratorOptions): Promise<void> {
  const { packageManager } = options;

  await generateProject({
    ...options,
    title: 'Creating Kotodayori + Cloudflare Workers project...',
    templateName: 'workers',
    nextSteps: {
      steps: [
        {
          label: 'Set up environment variables:',
          command: 'cp .dev.vars.example .dev.vars',
          note: 'Then edit .dev.vars with your Stripe API keys',
        },
        {
          label: 'Start the development server:',
          command: `${packageManager} run dev`,
        },
        {
          label: 'Test webhooks with Stripe CLI:',
          command: 'stripe listen --forward-to localhost:8787/webhook',
          note: 'stripe trigger payment_intent.succeeded',
        },
      ],
    },
  });
}