import { GoogleGenAI } from "@google/genai";
import fs from "fs";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
    const template = fs.readFileSync("./public/prompt-template.md", "utf8");
    let prompt = template.replace("{TITLE}", "Perang Dunia II");
    prompt = prompt.replace("{TOPIC}", "Sejarah Perang Dunia II Eropa");
    prompt = prompt.replace("{CLUE_COUNT}", "5");
    prompt = prompt.replace("{SOURCE}", "Buku sejarah umum");

    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: 0.7,
        }
      });
    console.log(response.text);
}
run();
