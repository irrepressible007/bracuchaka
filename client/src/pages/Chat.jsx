import React, { useEffect, useRef, useState } from 'react';
import api, { errorMessage } from '../utils/api';
import { useLive } from '../utils/live';
import { useSession } from '../utils/session';

const clock = (date) => new Date(date).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

// Chat between the passenger and driver of one ride. Messages are stored on the
// server, so they survive a page reload. role is 'driver' or 'rider'.
const Chat = ({ rideId, role }) => {
  const { user } = useSession();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  // Adds messages in order. The same one can arrive twice (sending + refreshing).
  const merge = (incoming) => setMessages((prev) => {
    const fresh = incoming.filter((m) => !prev.some((p) => p._id === m._id));
    return fresh.length ? [...prev, ...fresh].sort((a, b) => (a._id < b._id ? -1 : 1)) : prev;
  });

  useLive(['message'], async () => {
    try {
      const after = messages.at(-1)?._id;
      merge((await api.get(`/rides/request/${rideId}/messages`, { params: { after } })).data);
    } catch {
      // The next refresh tries again.
    }
  }, 4000);

  // Scrolls only the message list. scrollIntoView would also move the page.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    setError('');
    try {
      merge([(await api.post(`/rides/request/${rideId}/messages`, { text })).data]);
      setInput('');
    } catch (err) {
      setError(errorMessage(err, 'Your message was not sent. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
      <div className="bg-brand-600 p-3 text-white font-bold">
        Chat with {role === 'driver' ? 'Passenger' : 'Driver'}
      </div>

      <div ref={listRef} className="flex-1 p-4 overflow-y-auto bg-gray-50 h-64" aria-live="polite">
        {messages.length === 0 && (
          <div className="text-center text-gray-500 text-sm mt-10">No messages yet. Start the conversation!</div>
        )}
        {messages.map((msg) => {
          const mine = msg.sender === user?.id;
          return (
            <div key={msg._id} className={`mb-3 flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[75%] p-3 rounded-lg text-sm shadow-sm ${mine
                ? 'bg-brand-600 text-white rounded-br-none'
                : 'bg-white text-gray-800 border border-gray-200 rounded-bl-none'}`}
              >
                <p className="break-words whitespace-pre-wrap">{msg.text}</p>
                <p className={`text-[10px] mt-1 text-right ${mine ? 'text-brand-200' : 'text-gray-500'}`}>{clock(msg.createdAt)}</p>
              </div>
            </div>
          );
        })}
      </div>

      {error && <p className="px-4 py-2 text-sm text-red-700 bg-red-50" role="alert">{error}</p>}
      <form className="p-3 bg-white border-t border-gray-100 flex gap-2" onSubmit={sendMessage}>
        <input
          type="text"
          className="flex-1 min-w-0 border border-gray-300 rounded-full px-4 py-2 text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition-all"
          placeholder="Type a message..."
          aria-label="Message"
          maxLength={1000}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button
          type="submit"
          aria-label="Send"
          className="bg-brand-600 hover:bg-brand-700 text-white rounded-full p-2 w-10 h-10 flex items-center justify-center transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          disabled={!input.trim() || sending}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path></svg>
        </button>
      </form>
    </div>
  );
};

export default Chat;
