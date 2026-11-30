export const getWorkOrderStatusColor = (status: string) => {
    switch (status) {
        case 'completed': return 'bg-green-100 text-green-700 border-green-200';
        case 'in-progress': return 'bg-blue-100 text-blue-700 border-blue-200';
        case 'review': return 'bg-purple-100 text-purple-700 border-purple-200';
        case 'revisions': return 'bg-orange-100 text-orange-700 border-orange-200';
        case 'pending': return 'bg-gray-100 text-gray-700 border-gray-200';
        case 'cancelled': return 'bg-red-100 text-red-700 border-red-200';
        default: return 'bg-gray-100 text-gray-700 border-gray-200';
    }
};

export const getWorkOrderStatusLabel = (status: string) => {
    return status.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
};
