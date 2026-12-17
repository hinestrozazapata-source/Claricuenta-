import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Check,
  Cloud,
  FileSpreadsheet,
  HelpCircle,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  Save,
  ScanLine,
  X,
} from 'lucide-react';
import {
  type ActiveSection,
  type AuditProfile,
  createDefaultProfile,
  type ExpenseCategory,
  type ExpenseRecord,
} from './types/audit';
import { auth, signInWithGoogle, signOutAccount } from './lib/firebase';
import {
  createCloudExpense,
  deleteCloudExpense,
  ensureCloudProfile,
  fetchCloudExpenses,
  loadLocalExpenses,
  loadLocalProfile,
  sanitizeExpensePayload,
  sanitizeId,
  saveCloudProfile,
  saveLocalExpenses,
  saveLocalProfile,
  seedCloudExpensesBatch,
  updateCloudExpense,
} from './lib/auditStore';
import { deleteEvidenceFromVault } from './lib/evidenceStore';
import { buildSampleExpenses } from './lib/sampleData';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { DashboardView } from './components/DashboardView';
import { ReceiptScannerView } from './components/ReceiptScannerView';
import { ExpensesLedgerView } from './components/ExpensesLedgerView';
import { ReportsView } from './components/ReportsView';
import { GuideView } from './components/GuideView';
import { HelpView } from './components/HelpView';
import { EvidenceDetailModal } from './components/EvidenceDetailModal';

const SECTION_META: Record<ActiveSection, { label: string; path: string }> = {
  panel: { label: 'Panel', path: '/' },
  escanear: { label: 'Escanear', path: '/escanear' },
  movimientos: { label: 'Movimientos', path: '/movimientos' },
  reportes: { label: 'Reportes', path: '/reportes' },
  guia: { label: 'Guía', path: '/guia' },
  ayuda: { label: 'Ayuda', path: '/ayuda' },
};

function getInitialSectionFromPath(): ActiveSection {
  const pathname = window.location.pathname.toLowerCase();
  if (pathname.includes('/guia')) return 'guia';
  if (pathname.includes('/ayuda')) return 'ayuda';
  if (pathname.includes('/escanear')) return 'escanear';
  if (pathname.includes('/movimientos')) return 'movimientos';
  if (pathname.includes('/reportes')) return 'reportes';
  return 'panel';
}

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>(getInitialSectionFromPath);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [profile, setProfile] = useState<AuditProfile>(() => loadLocalProfile());
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() => loadLocalExpenses());
  const [loadingCloudData, setLoadingCloudData] = useState(false);

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSavingChanges, setIsSavingChanges] = useState(false);
  const [lastSavedLabel, setLastSavedLabel] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<{ type: 'info' | 'error'; text: string } | null>(
    null
  );

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number | 'all'>(currentYear);
  const [dashboardMonth, setDashboardMonth] = useState<number | 'all'>('all');
  const [ledgerMonthFilter, setLedgerMonthFilter] = useState<number | 'all'>('all');
  const [ledgerCategoryFilter, setLedgerCategoryFilter] = useState<ExpenseCategory | 'all'>('all');
  const [inspectingExpense, setInspectingExpense] = useState<ExpenseRecord | null>(null);
  const [isSeedingDemo, setIsSeedingDemo] = useState(false);
  const [hasExportedReport, setHasExportedReport] = useState(false);

  const navigate = useCallback((section: ActiveSection) => {
    setActiveSection(section);
    setMobileNavOpen(false);
    const targetPath = SECTION_META[section].path;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ section }, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => setActiveSection(getInitialSectionFromPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load Firestore data only after authReady && user
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProfile(loadLocalProfile());
      setExpenses(loadLocalExpenses());
      return;
    }

    let cancelled = false;
    setLoadingCloudData(true);
    setBannerNotice(null);

    (async () => {
      try {
        const cloudProfile = await ensureCloudProfile(user.uid, user.displayName);
        const cloudExpenses = await fetchCloudExpenses(user.uid);
        if (!cancelled) {
          setProfile(cloudProfile);
          setExpenses(cloudExpenses);
          setHasUnsavedChanges(false);
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Error al conectar con Firestore.';
          if (msg.includes('Quota exceeded')) {
            setBannerNotice({
              type: 'error',
              text: 'Se alcanzó la cuota diaria gratuita de Firestore (se restablece a medianoche hora Pacífico). Tus cambios siguen operando en modo local.',
            });
          } else {
            setBannerNotice({
              type: 'error',
              text: 'No fue posible sincronizar con la nube en este momento. Revisa tu conexión o permisos.',
            });
          }
        }
      } finally {
        if (!cancelled) setLoadingCloudData(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentYear, currentYear - 1]);
    for (const e of expenses) {
      const y = Number(e.date.slice(0, 4));
      if (y >= 2020 && y <= 2100) set.add(y);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [expenses, currentYear]);

  const handleProfileChange = (patch: Partial<AuditProfile>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
    setHasUnsavedChanges(true);
  };

  const handleResetProfileParams = () => {
    setProfile((prev) => ({
      ...prev,
      holderName: '',
      beneficiaryName: '',
      coParentName: '',
      monthlyQuota: 0,
      sharedSplitPercent: 50,
      auditMode: 'cuota_alimentaria',
      currency: 'COP',
    }));
    setHasUnsavedChanges(true);
  };

  // Explicit "Guardar cambios" action
  const handleSaveChanges = async () => {
    setIsSavingChanges(true);
    setBannerNotice(null);
    try {
      if (user) {
        const saved = await saveCloudProfile(user.uid, profile);
        setProfile(saved);
      } else {
        saveLocalProfile(profile);
        saveLocalExpenses(expenses);
      }
      setHasUnsavedChanges(false);
      const timeStr = new Date().toLocaleTimeString('es-CO', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setLastSavedLabel(`Guardado ${timeStr}`);
      setBannerNotice({
        type: 'info',
        text: user
          ? `Cambios guardados y sincronizados en la nube (${timeStr}).`
          : `Cambios guardados localmente en este dispositivo (${timeStr}).`,
      });
    } catch (err) {
      setBannerNotice({
        type: 'error',
        text:
          err instanceof Error
            ? `Error al guardar cambios: ${err.message}`
            : 'No se pudieron guardar los cambios.',
      });
    } finally {
      setIsSavingChanges(false);
    }
  };

  const handleCreateExpense = async (
    draft: Omit<ExpenseRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const uid = user?.uid || 'local-user';
    if (user) {
      const created = await createCloudExpense(user.uid, { ...draft, ownerId: uid });
      setExpenses((prev) => [created, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
    } else {
      const clean = sanitizeExpensePayload({ ...draft, ownerId: uid }, uid);
      const created: ExpenseRecord = {
        id: sanitizeId(`exp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
        ...clean,
      };
      setExpenses((prev) => {
        const next = [created, ...prev].sort((a, b) => b.date.localeCompare(a.date));
        saveLocalExpenses(next);
        return next;
      });
    }
    const yr = Number(draft.date.slice(0, 4));
    if (yr >= 2020 && yr <= 2100) setSelectedYear(yr);
    const timeStr = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
    setLastSavedLabel(`Guardado ${timeStr}`);
  };

  const handleUpdateExpense = async (
    expenseId: string,
    previousStatus: ExpenseRecord['reimbursementStatus'],
    updated: Omit<ExpenseRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const uid = user?.uid || 'local-user';
    if (user) {
      const saved = await updateCloudExpense(user.uid, expenseId, previousStatus, {
        ...updated,
        ownerId: uid,
      });
      setExpenses((prev) =>
        prev
          .map((item) => (item.id === expenseId ? saved : item))
          .sort((a, b) => b.date.localeCompare(a.date))
      );
      setInspectingExpense(saved);
    } else {
      const clean = sanitizeExpensePayload({ ...updated, ownerId: uid }, uid);
      const saved: ExpenseRecord = { id: expenseId, ...clean };
      setExpenses((prev) => {
        const next = prev
          .map((item) => (item.id === expenseId ? saved : item))
          .sort((a, b) => b.date.localeCompare(a.date));
        saveLocalExpenses(next);
        return next;
      });
      setInspectingExpense(saved);
    }
  };

  const handleMarkReimbursed = async (expense: ExpenseRecord) => {
    await handleUpdateExpense(expense.id, expense.reimbursementStatus, {
      date: expense.date,
      merchant: expense.merchant,
      description: expense.description,
      amount: expense.amount,
      category: expense.category,
      scope: expense.scope,
      documentType: expense.documentType,
      invoiceNumber: expense.invoiceNumber,
      hasEvidence: expense.hasEvidence,
      evidenceId: expense.evidenceId,
      evidenceName: expense.evidenceName,
      evidenceHash: expense.evidenceHash,
      splitPercent: expense.splitPercent,
      reimbursementStatus: 'reembolsado',
      notes: expense.notes,
      aiClassified: expense.aiClassified,
    });
    setBannerNotice({
      type: 'info',
      text: `Reembolso confirmado para «${expense.merchant}».`,
    });
  };

  const handleDeleteExpense = async (expense: ExpenseRecord) => {
    if (user) {
      await deleteCloudExpense(user.uid, expense.id);
      setExpenses((prev) => prev.filter((item) => item.id !== expense.id));
    } else {
      setExpenses((prev) => {
        const next = prev.filter((item) => item.id !== expense.id);
        saveLocalExpenses(next);
        return next;
      });
    }
    if (expense.evidenceId) {
      await deleteEvidenceFromVault(expense.evidenceId);
    }
  };

  const handleLoadSampleData = async () => {
    if (profile.demoSeeded) return;
    setIsSeedingDemo(true);
    setBannerNotice(null);
    try {
      const uid = user?.uid || 'local-user';
      const samples = buildSampleExpenses(uid);
      if (user) {
        const created = await seedCloudExpensesBatch(user.uid, samples);
        setExpenses((prev) => [...created, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
        setProfile((prev) => ({ ...prev, demoSeeded: true }));
      } else {
        const nextExpenses = [...samples, ...expenses].sort((a, b) => b.date.localeCompare(a.date));
        const nextProfile = { ...profile, demoSeeded: true };
        setExpenses(nextExpenses);
        setProfile(nextProfile);
        saveLocalExpenses(nextExpenses);
        saveLocalProfile(nextProfile);
      }
      setSelectedYear(currentYear);
      setBannerNotice({
        type: 'info',
        text: 'Se cargaron 9 movimientos de ejemplo para explorar gráficos y reportes.',
      });
    } catch (err) {
      setBannerNotice({
        type: 'error',
        text:
          err instanceof Error
            ? `No se pudieron cargar los ejemplos: ${err.message}`
            : 'No se pudieron cargar los datos de ejemplo.',
      });
    } finally {
      setIsSeedingDemo(false);
    }
  };

  const handleSignIn = async () => {
    setAuthLoading(true);
    setBannerNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setBannerNotice({
        type: 'error',
        text:
          err instanceof Error
            ? `No se completó el inicio de sesión: ${err.message}`
            : 'No se pudo iniciar sesión con Google.',
      });
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    try {
      await signOutAccount();
      setProfile(createDefaultProfile('local-user'));
      setExpenses(loadLocalExpenses());
      setHasUnsavedChanges(false);
    } finally {
      setAuthLoading(false);
    }
  };

  const navItems: {
    id: ActiveSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'panel', label: 'Panel', icon: LayoutDashboard },
    { id: 'escanear', label: 'Escanear', icon: ScanLine },
    { id: 'movimientos', label: 'Movimientos', icon: BarChart3 },
    { id: 'reportes', label: 'Reportes', icon: FileSpreadsheet },
    { id: 'guia', label: 'Guía', icon: BookOpen },
    { id: 'ayuda', label: 'Ayuda', icon: HelpCircle },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand Zone */}
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => navigate('panel')}
          className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap cursor-pointer"
        >
          ClariCuenta
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Cerrar menú"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Root Navigation */}
      <nav aria-label="Navegación principal" className="flex-1 p-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-emerald-50 text-emerald-900 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-700' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Install & Account Sync Footer */}
      <div className="p-4 border-t border-slate-200 space-y-3 shrink-0">
        <PWAInstallButton />

        <div className="pt-2 border-t border-slate-100">
          {user ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <Cloud className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="truncate" title={user.email || ''}>
                  {user.email || user.displayName || 'Cuenta sincronizada'}
                </span>
              </div>
              <button
                type="button"
                disabled={authLoading}
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={handleSignIn}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              {authLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogIn className="w-3.5 h-3.5 text-emerald-700" />
              )}
              <span>Sincronizar con Google</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{renderSidebarContent()}</div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Top Bar Contract: Breadcrumb on left + Save / Install actions on right */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Abrir menú de navegación"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold text-slate-500 hidden sm:inline whitespace-nowrap">
                ClariCuenta
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {SECTION_META[activeSection].label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {lastSavedLabel && !hasUnsavedChanges && (
              <span className="hidden md:inline-flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap">
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                {lastSavedLabel}
              </span>
            )}

            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={handleSaveChanges}
              disabled={isSavingChanges}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hasUnsavedChanges
                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {isSavingChanges ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{hasUnsavedChanges ? 'Guardar cambios*' : 'Guardar cambios'}</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {bannerNotice && (
            <div
              role="status"
              className={`mb-6 px-4 py-3 rounded-lg border text-sm flex items-center justify-between gap-3 ${
                bannerNotice.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <span>{bannerNotice.text}</span>
              <button
                type="button"
                onClick={() => setBannerNotice(null)}
                aria-label="Cerrar aviso"
                className="p-1 hover:bg-black/5 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {loadingCloudData ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-slate-600">
              <Loader2 className="w-7 h-7 text-emerald-700 animate-spin" />
              <span>Cargando tu libro de auditoría desde la nube...</span>
            </div>
          ) : (
            <>
              {activeSection === 'panel' && (
                <DashboardView
                  profile={profile}
                  expenses={expenses}
                  selectedYear={selectedYear}
                  selectedMonth={dashboardMonth}
                  availableYears={availableYears}
                  onPeriodChange={(nextYear, nextMonth) => {
                    setSelectedYear(nextYear);
                    setDashboardMonth(nextMonth);
                  }}
                  onResetFilters={() => {
                    setSelectedYear('all');
                    setDashboardMonth('all');
                    setLedgerMonthFilter('all');
                    setLedgerCategoryFilter('all');
                  }}
                  onProfileChange={handleProfileChange}
                  onResetProfileParams={handleResetProfileParams}
                  onSaveChanges={handleSaveChanges}
                  hasUnsavedChanges={hasUnsavedChanges}
                  isSavingChanges={isSavingChanges}
                  onGoScan={() => navigate('escanear')}
                  onFilterByCategory={(cat) => {
                    setLedgerCategoryFilter(cat);
                    setLedgerMonthFilter('all');
                    navigate('movimientos');
                  }}
                  onFilterByMonth={(monthIdx) => {
                    setLedgerMonthFilter(monthIdx);
                    setLedgerCategoryFilter('all');
                    navigate('movimientos');
                  }}
                  onLoadSampleData={handleLoadSampleData}
                  isSeedingDemo={isSeedingDemo}
                />
              )}

              {activeSection === 'escanear' && (
                <ReceiptScannerView
                  profile={profile}
                  onSaveExpense={handleCreateExpense}
                  onNavigateToLedger={() => navigate('movimientos')}
                />
              )}

              {activeSection === 'movimientos' && (
                <ExpensesLedgerView
                  profile={profile}
                  expenses={expenses}
                  selectedYear={selectedYear}
                  availableYears={availableYears}
                  initialMonthFilter={ledgerMonthFilter}
                  initialCategoryFilter={ledgerCategoryFilter}
                  onYearChange={setSelectedYear}
                  onClearPresetFilters={() => {
                    setLedgerMonthFilter('all');
                    setLedgerCategoryFilter('all');
                  }}
                  onInspectExpense={setInspectingExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onMarkReimbursed={handleMarkReimbursed}
                  onGoScan={() => navigate('escanear')}
                />
              )}

              {activeSection === 'reportes' && (
                <ReportsView
                  profile={profile}
                  expenses={expenses}
                  selectedYear={selectedYear}
                  availableYears={availableYears}
                  onYearChange={setSelectedYear}
                  onInspectExpense={setInspectingExpense}
                  onReportExported={() => setHasExportedReport(true)}
                />
              )}

              {activeSection === 'guia' && <GuideView onNavigate={navigate} />}

              {activeSection === 'ayuda' && (
                <HelpView
                  profile={profile}
                  expenses={expenses}
                  hasExportedReport={hasExportedReport}
                  onNavigate={navigate}
                  onLoadSampleData={handleLoadSampleData}
                  isSeedingDemo={isSeedingDemo}
                />
              )}
            </>
          )}
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-slate-200 px-4 sm:px-6 lg:px-8 py-4 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>ClariCuenta — Auditoría financiera personal y de cuota alimentaria</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('guia')}
              className="hover:text-slate-900 hover:underline cursor-pointer"
            >
              Guía
            </button>
            <button
              type="button"
              onClick={() => navigate('ayuda')}
              className="hover:text-slate-900 hover:underline cursor-pointer"
            >
              Ayuda
            </button>
          </div>
        </footer>
      </div>

      {/* Evidence Detail & Edit Modal */}
      <EvidenceDetailModal
        expense={inspectingExpense}
        profile={profile}
        onClose={() => setInspectingExpense(null)}
        onUpdateExpense={handleUpdateExpense}
      />

      <OfflineIndicator />
    </div>
  );
}
