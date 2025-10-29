import express from "express";
const app = express();
app.get("/", (req, res) => res.send("OK"));
app.listen(5173, () => console.log("listening 5173"));
