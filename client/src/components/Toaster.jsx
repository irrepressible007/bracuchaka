import React, { useEffect, useState } from 'react';
import { onToast } from '../utils/toast';

const Toaster = () => {
  const [items, setItems] = useState([]);

  useEffect(() => onToast((item) => {
    setItems((prev) => [...prev.slice(-2), item]);
    setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== item.id)), 6000);
  }), []);

  return (
    <div className="fixed top-20 lg:top-6 inset-x-4 sm:left-auto sm:right-6 sm:w-96 z-[70] space-y-2 pointer-events-none" role="status" aria-live="polite">
      {items.map((item) => (
        <div
          key={item.id}
          className={`animate-slide-up px-5 py-3 rounded-lg shadow-lg font-medium text-sm text-white ${item.type === 'error' ? 'bg-red-700' : 'bg-gray-800'}`}
        >
          {item.message}
        </div>
      ))}
    </div>
  );
};

export default Toaster;
