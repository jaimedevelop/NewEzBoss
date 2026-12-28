import React from 'react';
import { User, Building, Cog, Database, Bell, Shield, CreditCard, Search } from 'lucide-react';
import { useAuthContext } from '../../../contexts/AuthContext';

interface SettingsNavigationProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
}

const SettingsNavigation: React.FC<SettingsNavigationProps> = ({ activeTab, onTabChange }) => {
  const { accountKind } = useAuthContext();
  const tabs = [
    { id: 'profile', name: 'User Profile', icon: User },
    { id: 'company', name: 'Company Info', icon: Building },
    ...(accountKind === 'owner' ? [{ id: 'directory', name: 'Browser Profile', icon: Search }] : []),
    { id: 'payments', name: 'Payments & Payouts', icon: CreditCard },
    { id: 'preferences', name: 'Preferences', icon: Cog },
    { id: 'notifications', name: 'Notifications', icon: Bell },
    { id: 'security', name: 'Security', icon: Shield },
    { id: 'data', name: 'Account requests & terms', icon: Database },
  ];

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-2">
      <nav aria-label="Settings" className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              aria-current={activeTab === tab.id ? 'page' : undefined}
              onClick={() => onTabChange(tab.id)}
              className={`w-full flex gap-3 text-left items-center px-3 py-3 leading-5 text-sm font-medium rounded-lg transition-all duration-200 ${
                activeTab === tab.id
                  ? 'bg-orange-600 text-white shadow-sm hover:bg-orange-700'
                  : 'text-slate-700 hover:bg-orange-50 hover:text-orange-800'
              }`}
            >
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
              <span>{tab.name}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

export default SettingsNavigation;
