require('dotenv').config();
const express = require('express');
const fetch = require('node-fetch');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// In-memory chat sessions
let chatSessions = {}; // { id1: [messages], id2: [messages], ... }
let sessionList = [];

app.get('/', (req, res) => {
  let sessionId = req.query.session;
  if (!sessionId || !chatSessions[sessionId]) {
    sessionId = uuidv4();
    chatSessions[sessionId] = [
      { role: 'system', content: 'You are ChatGPT, a helpful assistant.' }
    ];
    sessionList.unshift({ id: sessionId, title: `Chat ${sessionList.length + 1}` });
  }

  const messages = chatSessions[sessionId];
  res.render('chat', {
    messages,
    sessionId,
    history: sessionList
  });
});

app.post('/chat', async (req, res) => {
  const { message, sessionId } = req.body;
  if (!message || !sessionId) return res.status(400).json({ error: 'Missing message or session ID.' });

  chatSessions[sessionId] = chatSessions[sessionId] || [
    { role: 'system', content: 'You are ChatGPT, a helpful assistant.' }
  ];

  chatSessions[sessionId].push({ role: 'user', content: message });

  const isImagePrompt = message.toLowerCase().includes('draw') || message.toLowerCase().includes('generate image') || message.startsWith('/image');

  if (isImagePrompt) {
    try {
      const dalleRes = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${OPENAI_API_KEY}`
        },
        body: JSON.stringify({
          prompt: message.replace('/image', '').trim(),
          n: 1,
          size: '512x512'
        })
      });
      const dalleData = await dalleRes.json();
      const imageUrl = dalleData.data?.[0]?.url;
      if (imageUrl) {
        chatSessions[sessionId].push({
          role: 'assistant',
          content: `<img src="${imageUrl}" alt="Generated image" class="generated-img" />`
        });
        return res.json({ messages: chatSessions[sessionId] });
      } else {
        chatSessions[sessionId].push({ role: 'assistant', content: 'Sorry, I could not generate the image.' });
        return res.json({ messages: chatSessions[sessionId] });
      }
    } catch (error) {
      chatSessions[sessionId].push({ role: 'assistant', content: 'Image generation failed.' });
      return res.json({ messages: chatSessions[sessionId] });
    }
  }

  // Text response (chat)
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: chatSessions[sessionId]
      })
    });

    const data = await response.json();
    const assistantMessage = data.choices[0].message.content;
    chatSessions[sessionId].push({ role: 'assistant', content: assistantMessage });

    res.json({ messages: chatSessions[sessionId] });
  } catch (err) {
    res.status(500).json({ error: 'OpenAI API error.' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
