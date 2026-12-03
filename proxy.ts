import { auth } from "@/src/lib/auth";

export default auth.middleware({
  loginUrl: "/login",
  publicRoutes: ["/login"],
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
