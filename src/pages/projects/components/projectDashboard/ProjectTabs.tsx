// src/pages/projects/components/projectDashboard/ProjectTabs.tsx

import React, { useEffect, useRef } from 'react';
import {
    ClipboardList,
    ListChecks,
    FileText,
    Wrench,
    Package,
    Truck,
    Users,
    Image,
    DollarSign,
    MessageSquare,
} from 'lucide-react';

export type TabType =
    | 'overview'
    | 'estimates'
    | 'work-orders'
    | 'punch-list'
    | 'inventory'
    | 'shipments'
    | 'team'
    | 'inspections'
    | 'documentation'
    | 'financials'
    | 'communication';

interface ProjectTabsProps {
    activeTab: TabType;
    onTabChange: (tab: TabType) => void;
}

const tabs = [
        { id: 'overview', label: 'Overview', icon: ClipboardList },
        { id: 'estimates', label: 'Estimates', icon: FileText },
        { id: 'work-orders', label: 'Work Orders', icon: Wrench },
        { id: 'punch-list', label: 'Punch-list', icon: ListChecks },
        { id: 'inventory', label: 'Inventory & Purchasing', icon: Package },
        { id: 'shipments', label: 'Shipping & Receiving', icon: Truck },
        { id: 'team', label: 'Team', icon: Users },
        { id: 'inspections', label: 'Inspections', icon: ClipboardList },
        { id: 'documentation', label: 'Documentation', icon: Image },
        { id: 'financials', label: 'Financials', icon: DollarSign },
        { id: 'communication', label: 'Communication', icon: MessageSquare },
] as const;

export function projectTab(value: string | null): TabType {
    return tabs.find(tab => tab.id === value)?.id ?? 'overview';
}

const ProjectTabs: React.FC<ProjectTabsProps> = ({ activeTab, onTabChange }) => {
    const tabBarRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const tabBar = tabBarRef.current;
        if (!tabBar) return;

        const scrollTabs = (event: WheelEvent) => {
            const { deltaMode, deltaX, deltaY } = event;
            if (event.ctrlKey || event.shiftKey || Math.abs(deltaX) >= Math.abs(deltaY)) return;

            const maxScroll = tabBar.scrollWidth - tabBar.clientWidth;
            const currentScroll = tabBar.scrollLeft;
            if (maxScroll <= 0 || (deltaY < 0 && currentScroll <= 0)
                || (deltaY > 0 && currentScroll >= maxScroll - 1)) return;

            // Wheel deltas can be reported in pixels, lines, or pages.
            const scale = deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
                : deltaMode === WheelEvent.DOM_DELTA_PAGE ? tabBar.clientWidth : 1;
            event.preventDefault();
            tabBar.scrollLeft += deltaY * scale;
        };

        tabBar.addEventListener('wheel', scrollTabs, { passive: false });
        return () => tabBar.removeEventListener('wheel', scrollTabs);
    }, []);

    return (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            {/* Tab Navigation */}
            <div ref={tabBarRef} className="border-b border-gray-200 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div className="flex" role="group" aria-label="Project sections">
                    {tabs.map((tab) => {
                        const Icon = tab.icon;
                        return (
                            <button
                                key={tab.id}
                                aria-pressed={activeTab === tab.id}
                                onClick={() => onTabChange(tab.id as TabType)}
                                className={`flex items-center gap-2 px-6 py-4 font-medium text-sm whitespace-nowrap transition-colors border-b-2 ${activeTab === tab.id
                                        ? 'border-orange-500 text-orange-600 bg-orange-50'
                                        : 'border-transparent text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                                    }`}
                            >
                                <Icon className="w-4 h-4" />
                                {tab.label}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

export default ProjectTabs;
