import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const directory = path.join(os.tmpdir(), `margin-tests-${process.pid}`);
fs.rmSync(directory, { recursive: true, force: true });
fs.mkdirSync(directory, { recursive: true });
process.env.KNOWLEDGE_DATA_DIR = directory;
