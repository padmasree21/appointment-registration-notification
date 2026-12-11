import {readFile} from "node:fs/promises";
const dataUrl = new URL("../../../../data/appointments.json", import.meta.url);
export default async function list(c) {
  const rows = JSON.parse(await readFile(dataUrl, "utf8"));
  return c.json(rows);
}
