/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CadStudio3D } from "./components/CadStudio3D";

export default function App() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Main Content */}
      <div className="flex-1">
        <CadStudio3D />
      </div>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 print:hidden">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4">
          <span>
            ITEN HOLZ GmbH · Sattel
          </span>
        </div>
      </footer>
    </div>
  );
}