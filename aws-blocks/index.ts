import { ApiNamespace, Scope, AuthCognito, Agent, BedrockModels } from '@aws-blocks/blocks';

const scope = new Scope('my-app');

const auth = new AuthCognito(scope, 'auth', {
  authFlowType: 'USER_PASSWORD_AUTH',
  passwordPolicy: { minLength: 8 },
  signInWith: ['username', 'email'],
  crossDomain: process.env.BLOCKS_SANDBOX === 'true',
});
export const authApi = auth.createApi();

const agent = new Agent(scope, 'chat', {
  model: { deployed: BedrockModels.BALANCED },
  systemPrompt: 'You are a helpful assistant. Answer concisely.',
});

export const api = new ApiNamespace(scope, 'api', (context) => ({
  async createConversation() {
    const user = await auth.requireAuth(context);
    const conversationId = await agent.createConversationId(user.username);
    return { conversationId };
  },

  async sendMessage(conversationId: string, message: string, channelId: string) {
    const user = await auth.requireAuth(context);
    await assertOwnsConversation(user.username, conversationId);
    await agent.stream(message, { conversationId, channelId, userId: user.username });
  },

  async getConversation(conversationId: string) {
    const user = await auth.requireAuth(context);
    await assertOwnsConversation(user.username, conversationId);
    const messages = await agent.getConversation(conversationId);
    return { messages };
  },

  async getChannel(channelId: string) {
    await auth.requireAuth(context);
    return agent.getChannel(channelId);
  },

  async listConversations() {
    const user = await auth.requireAuth(context);
    return await agent.listConversations(user.username);
  },

  async resume(
    channelId: string,
    responses: Array<{ interruptId: string; approved: boolean; trust?: boolean }>,
    conversationId: string,
  ) {
    const user = await auth.requireAuth(context);
    await assertOwnsConversation(user.username, conversationId);
    await agent.resume(channelId, responses, { conversationId, userId: user.username });
  },
}));

async function assertOwnsConversation(userId: string, conversationId: string) {
  const owned = await agent.listConversations(userId);
  if (!owned.some((c) => c.conversationId === conversationId)) {
    throw new Error('Conversation not found');
  }
}
