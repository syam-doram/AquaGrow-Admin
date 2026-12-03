import { apiFetch } from './aquagrowApi';

export const getChatbotResponse = async (message: string, history: any[] = []) => {
  try {
    const res = await apiFetch<{ text: string }>('/admin/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    });
    return res.text;
  } catch (error) {
    console.error('Chatbot Error:', error);
    return "I'm sorry, I encountered an error processing your request. Please try again.";
  }
};

export const getMarketInsights = async (query: string) => {
  try {
    const res = await apiFetch<{ text: string; sources: any[] }>('/admin/ai/market-insights', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
    return {
      text: res.text || '',
      sources: res.sources || [],
    };
  } catch (error) {
    console.error('Market Insights Error:', error);
    return { text: 'Failed to fetch market insights.', sources: [] };
  }
};
