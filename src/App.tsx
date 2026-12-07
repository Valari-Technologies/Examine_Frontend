import { BrowserRouter, Route, Routes } from 'react-router-dom';
import BuildTest from './pages/BuildTest';
import { Faqs, Features, NotFound, Pricing } from './pages/Content';
import Dashboard from './pages/Dashboard';
import Home from './pages/Home';
import Login from './pages/Login';
import RequireAuth from './components/RequireAuth';
import QuestionBank from './pages/QuestionBank';
import PreviewTest from './pages/PreviewTest';
import TakeTest from './pages/TakeTest';
import AdminShell from './pages/admin/AdminShell';

/**
 * Routes.
 *
 * The important one is `/:publicId` — a test lives at the root of the site, so
 * the test URL stays short enough to read out loud. That means the named routes
 * above it are effectively reserved words, and must be declared first: react-
 * router matches in order, so a test could never be created with the id
 * "pricing" and shadow that page.
 */
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/features" element={<Features />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/faqs" element={<Faqs />} />
        <Route path="/login" element={<Login mode="login" />} />
        <Route path="/register" element={<Login mode="register" />} />

        {/* Authored pages. An exam must have an owner, so the builder is not
            reachable without an account — the guard sends visitors to sign in
            and brings them back here afterwards. */}
        <Route
          path="/build"
          element={
            <RequireAuth>
              <BuildTest />
            </RequireAuth>
          }
        />
        <Route
          path="/bank"
          element={
            <RequireAuth>
              <QuestionBank />
            </RequireAuth>
          }
        />
        <Route
          path="/dashboard"
          element={
            <RequireAuth>
              <Dashboard />
            </RequireAuth>
          }
        />

        {/* A test and its admin area */}
        <Route path="/:publicId" element={<TakeTest />} />
        <Route path="/:publicId/admin" element={<AdminShell />} />
        <Route path="/:publicId/preview" element={<PreviewTest />} />

        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
