import { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "../auth/AuthContext.jsx";

export function useSocket(roomId) {
  const { token } = useAuth();
  const [messages, setMessages] = useState([]);
  const connection = useRef(null);

  useEffect(() => {
    setMessages([]);
    if (!token || !roomId) return;

    const url = import.meta.env.VITE_SOCKET_URL || "http://localhost:3001";
    const socket = io(url, { auth: { token }, autoConnect: false });
    const pending = [];

    function onConnect() {
      socket.emit("room:join", roomId);
      for (const text of pending.splice(0)) {
        socket.emit("chat:message", { roomId, text });
      }
    }

    function onMessage(message) {
      setMessages((previous) => [...previous, message]);
    }

    connection.current = (text) => {
      if (socket.connected) socket.emit("chat:message", { roomId, text });
      else pending.push(text);
    };
    socket.on("connect", onConnect);
    socket.on("chat:message", onMessage);
    socket.connect();

    return () => {
      connection.current = null;
      socket.off("chat:message", onMessage);
      socket.off("connect", onConnect);
      socket.disconnect();
    };
  }, [token, roomId]);

  const sendMessage = useCallback((text) => connection.current?.(text), []);
  return { messages, sendMessage };
}
