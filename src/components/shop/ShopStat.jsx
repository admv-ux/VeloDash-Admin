import React from 'react';
import { Card } from '@/components/ui/card';

/** The stat tile the shop panels share, so they read as one page. */
export default function ShopStat({ icon: Icon, label, value, tone = 'text-violet-500' }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <Icon className={`w-5 h-5 ${tone}`} />
        <div className="min-w-0">
          <p className="text-xs text-slate-500">{label}</p>
          <p className="text-xl font-bold text-slate-900 truncate">{value}</p>
        </div>
      </div>
    </Card>
  );
}
