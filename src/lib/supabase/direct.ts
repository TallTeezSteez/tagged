import { handle } from "@/backend";
import { BASE } from "./base";

// Server code talks to the backend directly instead of over the web.
export const HERE = "http://tagged.internal";
export const here = (trusted: boolean): typeof fetch => (input, init) => handle(new Request(input, init), BASE, {}, trusted);
