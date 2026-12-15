import { NavLink, Route, Routes, useLocation } from 'react-router'
import { BackupPage } from './pages/BackupPage'
import { CatalogPage } from './pages/CatalogPage'
import { GoalPage } from './pages/GoalPage'
import { GoalsPage } from './pages/GoalsPage'
import { LaunchPage } from './pages/launch/LaunchPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { TemplatePage } from './pages/TemplatePage'

const tabClass = (isActive: boolean) =>
  `flex-1 px-4 py-3 text-center text-sm font-medium sm:flex-none ${isActive ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'}`

export function App() {
  // « Mes objectifs » reste actif sur la page d'un objectif et sur la sauvegarde.
  const onCatalog = useLocation().pathname.startsWith('/catalogue')
  return (
    <>
      {/* Onglets : en bas sur mobile (à portée de pouce), en haut sur PC. */}
      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-800 bg-slate-900/95 backdrop-blur sm:static sm:border-t-0 sm:border-b">
        <div className="mx-auto flex max-w-xl items-center sm:gap-2">
          <span className="hidden pr-4 font-bold sm:block">Optimizer</span>
          <NavLink to="/" className={tabClass(!onCatalog)}>
            Mes objectifs
          </NavLink>
          <NavLink to="/catalogue" className={tabClass(onCatalog)}>
            Catalogue
          </NavLink>
        </div>
      </nav>

      <main className="mx-auto max-w-xl px-4 pt-8 pb-24 sm:pb-12">
        <Routes>
          <Route index element={<GoalsPage />} />
          <Route path="catalogue" element={<CatalogPage />} />
          <Route path="catalogue/:templateId" element={<TemplatePage />} />
          <Route path="catalogue/:templateId/lancer" element={<LaunchPage />} />
          <Route path="objectifs/:goalId" element={<GoalPage />} />
          <Route path="sauvegarde" element={<BackupPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </>
  )
}
