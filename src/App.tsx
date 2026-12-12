import { Link, Route, Routes } from "react-router-dom";
import { lazy, Suspense } from "react";
import Hub from "./pages/Hub";

const QuemSouEu = lazy(() => import("./games/quem-sou-eu/QuemSouEu"));
const Espiao = lazy(() => import("./games/espiao/Espiao"));
const Stop = lazy(() => import("./games/stop/Stop"));
const Tapple = lazy(() => import("./games/tapple/Tapple"));

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Hub />} />
      <Route
        path="/quem-sou-eu"
        element={
          <Suspense fallback={<p style={{ padding: 16 }}>Carregando…</p>}>
            <QuemSouEu />
          </Suspense>
        }
      />
      <Route
        path="/espiao"
        element={
          <Suspense fallback={<p style={{ padding: 16 }}>Carregando…</p>}>
            <Espiao />
          </Suspense>
        }
      />
      <Route
        path="/stop"
        element={
          <Suspense fallback={<p style={{ padding: 16 }}>Carregando…</p>}>
            <Stop />
          </Suspense>
        }
      />
      <Route
        path="/tapple"
        element={
          <Suspense fallback={<p style={{ padding: 16 }}>Carregando…</p>}>
            <Tapple />
          </Suspense>
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function NotFound() {
  return (
    <main className="hwrap">
      <h1>Página não encontrada</h1>
      <p className="hlead">Esse endereço não existe por aqui.</p>
      <Link className="hbtn" to="/">
        Voltar para os jogos
      </Link>
    </main>
  );
}
