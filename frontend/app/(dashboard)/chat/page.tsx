import { api } from '../../lib/api.server';
import ChatClient from './ChatClient';

export default async function ChatPage() {
  const { clinic } = await api.me();
  if (!clinic) return null;
  const boot = await api.bootstrap(clinic.id);
  return <ChatClient boot={boot} />;
}
