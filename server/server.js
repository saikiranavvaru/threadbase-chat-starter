import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { Server } from "socket.io";
import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import { verifyToken } from "./middleware/auth.js";

const app = express();
const corsOptions = { origin: "http://localhost:5173", credentials: true };
app.use(cors(corsOptions));
app.use(express.json());

// Demo users - log in as either to test chat in two windows.
const USERS = [
  { userId: 1, name: "Ada", email: "ada@threadbase.dev", password: "password" },
  { userId: 2, name: "Linus", email: "linus@threadbase.dev", password: "password" },
];

// POST /auth/login -> { accessToken, user }
app.post("/auth/login", (req, res) => {
  const { email, password } = req.body ?? {};
  const found = USERS.find((u) => u.email === email && u.password === password);
  if (!found) return res.status(401).json({ error: "Invalid credentials" });

  const accessToken = jwt.sign(
    { userId: found.userId, name: found.name },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );
  res.json({ accessToken, user: { userId: found.userId, name: found.name } });
});

// A normal protected route (unchanged, uses the HTTP verifyToken).
app.get("/api/me", verifyToken, (req, res) => res.json({ user: req.user }));

const httpServer = createServer(app);
const io = new Server(httpServer, { cors: corsOptions });

io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (typeof token !== "string" || !token) {
    return next(new Error("Authentication required"));
  }

  try {
    socket.data.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return next(new Error("Invalid or expired token"));
  }
  next();
});

function chatRoomId(id) {
  return typeof id === "string" && id.trim() && id.length <= 100 ? `chat:${id}` : null;
}

io.on("connection", (socket) => {
  socket.on("room:join", (id) => {
    const roomId = chatRoomId(id);
    if (roomId) socket.join(roomId);
  });

  socket.on("chat:message", (payload) => {
    const roomId = chatRoomId(payload?.roomId);
    const text = typeof payload?.text === "string" ? payload.text.trim() : "";
    if (!roomId || !socket.rooms.has(roomId) || !text || text.length > 2000) return;

    const message = {
      id: randomUUID(),
      text,
      user: socket.data.user.name,
      timestamp: new Date().toISOString(),
    };
    io.to(roomId).emit("chat:message", message);
  });
});

const PORT = process.env.PORT ?? 3001;
httpServer.listen(PORT, () => {
  console.log(`Server on http://localhost:${PORT}`);
  console.log("  POST /auth/login");
  console.log("  Socket.io: ready");
});
