import { ArrowLeft, Compass } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from './Button';

export function NotFoundPage({ homePath = '/dashboard', homeLabel = 'Back to Dashboard' }: { homePath?: string; homeLabel?: string }) {
  const navigate = useNavigate();

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-700">
          <Compass className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-uai-navy">Page Not Found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The route you requested does not exist or may have moved in this portal.
        </p>
        <div className="mt-5 flex justify-center">
          <Button size="sm" onClick={() => navigate(homePath, { replace: true })}>
            <ArrowLeft className="h-4 w-4" />
            {homeLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
