import express from "express";
import dotenv from "dotenv";
import pkg from "pg";
import path from "path";
import { fileURLToPath } from "url";

console.log("[TEST] Starting load...");

dotenv.config();
console.log("[TEST] dotenv loaded");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("[TEST] dirname", __dirname);

const { Pool } = pkg;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

pool.on("connect", () => console.log("[TEST] PG connected"));

const app = express();

app.get("/", (req, res) => {
  res.send("Server OK");
});

app.listen(5173, () => {
  console.log("[TEST] Listening on http://localhost:5173");
});
