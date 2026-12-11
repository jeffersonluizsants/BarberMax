import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy (ex-nome `middleware` no Next 16).
 *
 * ATENÇÃO: isto NÃO é a barreira de segurança. Serve apenas para:
 *  · redirecionar visitantes sem cookie de sessão direto para o login
 *  · evitar renderização inútil de páginas privadas
 *
 * A autorização real acontece no servidor (getAuthContext + requirePermission),
 * porque o cookie pode existir e estar revogado/expirado no banco.
 */

const PROTECTED_PREFIXES = ["/minha-conta", "/painel", "/admin", "/trocar-senha"];
const AUTH_PAGES = ["/login", "/cadastro", "/esqueci-senha", "/redefinir-senha"];

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;

  const sessionCookie =
    request.cookies.get("__Host-bm_session") ?? request.cookies.get("bm_session");

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  // Sem cookie em rota privada → login, preservando o destino.
  if (isProtected && !sessionCookie) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/trocar-senha") {
      loginUrl.searchParams.set("next", `${pathname}${search}`);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Com cookie nas telas de auth, o servidor decide o destino correto:
  // ele valida a sessão (inclusive revogação) e redireciona para o painel.
  // Aqui não redirecionamos, para não criar loop quando o cookie está vencido.

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Ignora estáticos, imagens e arquivos internos do Next.
     */
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)",
  ],
};
