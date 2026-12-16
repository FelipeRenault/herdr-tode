import { execFile } from "node:child_process";
export const state = { shared: {}, layout: { id: "root", children: [{ id: "tode-card" }] }, spaces: [{ id: "sp-active", active: true }] };
export const exec = (cmd, args) => new Promise((resolve) => execFile(cmd, args, (error, stdout, stderr) => resolve({ code: error ? error.code ?? 1 : 0, stdout, stderr })));
export const layout = () => state.layout;
export const shared = (key) => state.shared[key];
export const setShared = (key, value) => { state.shared[key] = value; return null; };
export const spaces = () => state.spaces;
