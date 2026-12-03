import { auth } from "@/src/lib/auth";

export const { GET, POST, PUT, PATCH, DELETE } = auth.handler();
