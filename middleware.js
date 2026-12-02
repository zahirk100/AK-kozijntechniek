// Afscherming van de interne prijsopgave-tool met een wachtwoord (HTTP Basic Auth).
// Het wachtwoord staat niet in de code: zet in Vercel onder Settings > Environment Variables
// de variabele PRIJSOPGAVE_WACHTWOORD en deploy opnieuw. Zonder die variabele blijft de tool dicht.
export const config = { matcher: ['/prijsopgave', '/prijsopgave/:path*', '/api/:path*'] };

export default function middleware(request) {
  const wachtwoord = process.env.PRIJSOPGAVE_WACHTWOORD;
  const auth = request.headers.get('authorization') || '';
  if (wachtwoord && auth.startsWith('Basic ')) {
    try {
      const decoded = atob(auth.slice(6));
      const pwd = decoded.slice(decoded.indexOf(':') + 1);
      if (pwd === wachtwoord) return; // toegang: verder naar de pagina
    } catch (e) { /* ongeldige header: weigeren */ }
  }
  return new Response(
    wachtwoord ? 'Alleen toegankelijk voor AK Kozijntechniek.' : 'De prijsopgave is nog niet ingesteld: zet PRIJSOPGAVE_WACHTWOORD in Vercel.',
    { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="AK Kozijntechniek prijsopgave", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' } }
  );
}
