import { ModalBugReportButton } from '../components/reports/BugReport';
import { ReportsBadge } from '../components/reports/ReportsBadge';
import { clearReportDiagnostics, APP_VERSION } from '../services/reports/diagnostics';
import { Bug } from 'lucide-react';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Search,
  FolderOpen,
  DollarSign,
  Settings,
  Menu,
  X,
  LayoutList,
  LogOut,
  User,
  ShoppingCart,
  Receipt,
  ClipboardList,
  ShieldCheck,
  Database,
  Crown,
  Briefcase,
  Wrench
} from 'lucide-react';
import { useAuthContext } from '../contexts/AuthContext';
import ProfileSquare from './ui/ProfileSquare';
import EstimateWritingIcon from './ui/EstimateWritingIcon';
import InventoryPackingIcon from './ui/InventoryPackingIcon';
import { Dropdown } from './forms/Dropdown';
import { usePermissionRefresh } from '../hooks/usePermissionRefresh';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const drawerPlayback = useRef<HTMLAnchorElement | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const location = useLocation();
  const { isSuperuser, currentUser, signOut, canAccessPage, canPerform, accountKind, memberships, membershipId, selectCompany, refreshPermissions } = useAuthContext();
  useEffect(() => { clearReportDiagnostics(); }, [currentUser?.uid, membershipId]);
  const activeMemberships = memberships.filter(m => m.isActive && m.companyIsActive && (m.kind === 'owner' || m.employeeIsActive));

  usePermissionRefresh(refreshPermissions, JSON.stringify([membershipId, location.pathname, location.search]));

  const isCollectionChat = /^\/collections\/ai\/?$/i.test(location.pathname);
  const isCollectionDetail = /^\/collections\/(?!new$|list$|create$|ai$)[^/]+$/.test(location.pathname);
  const isNoPaddingPage = /^\/estimates\/(?!new$)[^/]+$/.test(location.pathname)
    || /^\/projects\/(?!new$)[^/]+$/.test(location.pathname)
    || /^\/work-orders\/[^/]+$/.test(location.pathname);

  const holdDrawerForPlayback = useCallback((link: HTMLAnchorElement) => {
    if (!sidebarOpen) return;
    drawerPlayback.current = link;
    return (closeDrawer: boolean) => {
      if (drawerPlayback.current === link) {
        drawerPlayback.current = null;
        if (closeDrawer) setSidebarOpen(false);
      }
    };
  }, [sidebarOpen]);

  // Let an activated icon finish before closing the mobile drawer.
  useEffect(() => {
    if (drawerPlayback.current?.pathname !== location.pathname) {
      drawerPlayback.current = null;
      setSidebarOpen(false);
    }
  }, [location.pathname]);

  // Close sidebar on window resize to desktop size
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setSidebarOpen(false);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut();
      // Navigation to landing page will be handled automatically by auth state change
    } catch (error) {
      console.error('Error signing out:', error);
      setIsSigningOut(false);
    }
  };

  const navigation = [
    { name: 'Attendance', href: '/attendance', icon: ClipboardList, key: 'attendance' },
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, key: 'dashboard' },
    { name: 'Estimates', href: '/estimates', icon: EstimateWritingIcon, key: 'estimates' },
    { name: 'Projects', href: '/projects', icon: FolderOpen, key: 'projects' },
    { name: 'Inventory', href: '/inventory', icon: InventoryPackingIcon, key: 'inventory' },
    { name: 'Collections', href: '/collections', icon: LayoutList, key: 'collections' },
    { name: 'Work Orders', href: '/work-orders', icon: ClipboardList, key: 'work-orders' },
    { name: 'Claims', href: '/claims', icon: Wrench, key: 'claims' },
    { name: 'Finances', href: '/finances', icon: DollarSign, key: 'finances' },
    { name: 'Purchasing', href: '/purchasing', icon: ShoppingCart, key: 'purchasing' },
    { name: 'People', href: '/people', icon: User, key: ['employees', 'clients'] },
    { name: 'Point of Sale', href: '/point-of-sale', icon: Receipt, key: 'point-of-sale' },
    { name: 'Access Control', href: '/access-control', icon: ShieldCheck, key: 'access-control' },
    { name: 'Browser', href: '/browser', icon: Search, key: 'browser' },
    { name: 'Client Requests', href: '/estimate-requests', icon: ClipboardList, key: 'estimate-requests' },
    ...(isSuperuser ? [{name:'Reports',href:'/reports',icon:Bug,key:'reports'}] : []),
    { name: 'Database Management', href: '/database-management', icon: Database, key: 'database-management' },
  ].filter((item) => item.key === 'attendance' ? canAccessPage('attendance') && ((accountKind === 'employee' && canPerform('own:attendance')) || canPerform('read:employees')) : item.key === 'reports' ? isSuperuser : item.key === 'browser'
    ? activeMemberships.some(m => m.id === membershipId)
    : item.key === 'claims' ? canAccessPage('claims') && canPerform('read:estimates')
    : item.key === 'estimate-requests'
      ? canAccessPage('estimate-requests') && canPerform('read:estimate-requests')
      : canAccessPage(item.key));

  const isActive = (path: string) => {
    if (path === '/browser' && (location.pathname === '/marketplace' || location.pathname.startsWith('/marketplace/'))) return true;
    // Exact match or starts with path/
    const baseMatch = location.pathname === path || location.pathname.startsWith(`${path}/`);

    // Special case for Inventory: also match /products, /labor, /tools, /equipment
    if (path === '/inventory') {
      const inventoryPaths = ['/products', '/labor', '/tools', '/equipment'];
      return baseMatch || inventoryPaths.some(p =>
        location.pathname === p || location.pathname.startsWith(`${p}/`)
      );
    }

    return baseMatch;
  };

  return (
    <div className="flex h-screen h-[100dvh] overflow-hidden bg-gray-50">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-gray-900 bg-opacity-50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={`
        fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 transform transition-transform duration-300 ease-in-out
        lg:relative lg:shrink-0 lg:translate-x-0
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
      `}>
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="relative bg-slate-800 flex-shrink-0 min-h-32 flex flex-col justify-center">
            <button
              className="lg:hidden absolute z-30 top-2 left-2 text-gray-400 hover:text-white transition-colors duration-200"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
            >
              <X className="h-6 w-6" />
            </button>
            <ProfileSquare key={String(sidebarOpen)} onSignOut={handleSignOut} signingOut={isSigningOut} />
            {activeMemberships.length > 1 && (
              <Dropdown
                aria-label="Company"
                className="m-3"
                value={membershipId ?? ''}
                onChange={selectCompany}
                clearable={false}
                appearance="sidebar"
                color={activeMemberships.find(m => m.id === membershipId)?.kind === 'owner' ? 'orange' : 'regular'}
                options={activeMemberships.map(m => ({
                  value: m.id,
                  label: m.companyName?.trim() || `Company ${m.ownerId}`,
                  color: m.kind === 'owner' ? 'orange' : 'regular',
                  icon: m.kind === 'owner' ? <Crown className="h-4 w-4" aria-hidden="true" /> : <Briefcase className="h-4 w-4" aria-hidden="true" />,
                  iconLabel: m.kind === 'owner' ? 'Owner' : 'Employee',
                }))}
              />
            )}
          </div>

          {/* Navigation */}
          <nav className="flex-1 mt-8 px-4 overflow-y-auto scrollbar-hide" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
            <ul className="space-y-2">
              {navigation.map((item) => {
                const Icon = item.icon;
                const iconClass = `mr-3 h-5 w-5 transition-colors duration-200 ${isActive(item.href)
                  ? 'text-white'
                  : 'text-gray-400 group-hover:text-white'}`;
                return (
                  <li key={item.name}>
                    <Link
                      to={item.href}
                      className={`
                        group flex items-center px-4 py-3 text-sm font-medium rounded-lg transition-all duration-200
                        ${isActive(item.href)
                          ? 'bg-orange-600 text-white shadow-lg'
                          : 'text-gray-300 hover:bg-slate-800 hover:text-white'
                        }
                      `}
                    >
                      {Icon === EstimateWritingIcon || Icon === InventoryPackingIcon
                        ? <Icon className={iconClass} onActivate={holdDrawerForPlayback} />
                        : <Icon className={iconClass} />}
                      {item.name}
                      {item.href === '/reports' && <ReportsBadge />}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="mt-12 pt-4 border-t border-slate-700">
              {(accountKind === 'employee' || canAccessPage('settings')) && (
                <Link
                  to={accountKind === 'employee' ? '/my-profile' : '/settings'}
                  className={`
                    group flex items-center px-4 py-3 text-sm font-medium rounded-lg transition-all duration-200
                    ${isActive('/settings')
                      ? 'bg-orange-600 text-white shadow-lg'
                      : 'text-gray-300 hover:bg-slate-800 hover:text-white'
                    }
                  `}
                >
                  <Settings className={`mr-3 h-5 w-5 transition-colors duration-200 ${isActive('/settings') ? 'text-white' : 'text-gray-400 group-hover:text-white'
                    }`} />
                  Settings
                </Link>
              )}

              {/* Sign Out Button */}
              <button
                onClick={handleSignOut}
                disabled={isSigningOut}
                className="w-full mt-2 group flex items-center px-4 py-3 text-sm font-medium rounded-lg transition-all duration-200 text-red-500 hover:bg-slate-800 hover:text-red-400 border-2 border-red-600 hover:border-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <LogOut className="mr-3 h-5 w-5 transition-colors duration-200 text-red-500 group-hover:text-red-400" />
                {isSigningOut ? 'Signing out...' : 'Sign out of all accounts'}
              </button>
            </div>
          </nav>

          {/* Footer */}
          <div className="p-4 flex-shrink-0">
            <div className="bg-slate-800 rounded-lg p-3">
              <p className="text-xs text-gray-400">Version {APP_VERSION}</p>
              <p className="text-xs text-gray-500 mt-1">© 2026 EzBoss</p>
            </div>
          </div>
        </div>
      </div>

      <ModalBugReportButton />
      {/* Main content area */}
      <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">
        {/* Mobile menu button - fixed position for mobile only */}
        <button
          className="lg:hidden fixed top-4 left-4 z-30 p-2 bg-white rounded-lg shadow-md text-gray-500 hover:text-gray-700 transition-colors duration-200"
          onClick={() => setSidebarOpen(true)}
          aria-label="Open sidebar"
        >
          <Menu className="h-6 w-6" />
        </button>

        {/* Page content */}
        <main
          className={`flex-1 min-h-0 ${isNoPaddingPage ? 'pt-16 lg:pt-0' : 'p-4 sm:p-6 lg:p-8 pt-16 lg:pt-8'} ${isCollectionDetail || isCollectionChat ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'
            }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
};

export default Layout;
