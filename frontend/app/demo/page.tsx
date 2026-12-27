import type { Metadata } from 'next';
import DemoClient from './DemoClient';

export const metadata: Metadata = {
  title: 'Try the AI Receptionist',
  description: 'Chat with the AI receptionist against a demo clinic. No sign-up.',
};

export default function DemoPage() {
  return <DemoClient />;
}
