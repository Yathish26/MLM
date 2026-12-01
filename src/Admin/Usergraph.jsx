import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Loading from '../smallcomponents/Loading';
import { TreeCanvas, useAuthFetch, useLazyTree } from './networkTree';

export default function NetworkByCustomerID() {
  const navigate = useNavigate();

  const handleLogout = useCallback(() => {
    localStorage.removeItem('token');
    navigate('/admin');
  }, [navigate]);

  const authFetch = useAuthFetch(handleLogout);
  const tree = useLazyTree(authFetch);
  const { reset } = tree;

  const [customerIDInput, setCustomerIDInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [networkCount, setNetworkCount] = useState(null); // null = still counting
  const [recenterKey, setRecenterKey] = useState(0);
  const searchIdRef = useRef(0); // ignore responses from older searches

  useEffect(() => {
    if (!localStorage.getItem('token')) navigate('/admin');
  }, [navigate]);

  const handleSearch = async () => {
    const customerID = customerIDInput.trim();
    if (!customerID) return;

    const searchId = ++searchIdRef.current;
    setLoading(true);
    setError('');
    setNetworkCount(null);
    reset();

    // Count runs in parallel so the tree can show before it finishes
    authFetch(`/admin/tree/count/${encodeURIComponent(customerID)}`)
      .then((data) => searchId === searchIdRef.current && setNetworkCount(data.total))
      .catch((err) => console.error('Error counting network:', err));

    try {
      const { node } = await authFetch(`/admin/tree/node/${encodeURIComponent(customerID)}`);
      if (searchId !== searchIdRef.current) return;
      reset([node]);
      setRecenterKey((k) => k + 1);
    } catch (err) {
      if (searchId !== searchIdRef.current) return;
      console.error(err);
      setError(err.status === 404 ? 'Customer not found.' : 'An error occurred while fetching data.');
    } finally {
      if (searchId === searchIdRef.current) setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-100 flex flex-col">
      {/* Header bar */}
      <div className="flex items-center gap-2 px-2 sm:px-4 py-2 bg-white shadow z-20">
        <button
          onClick={() => navigate('/admin/sheet')}
          className="shrink-0 bg-gray-200 text-gray-700 px-2 sm:px-3 py-1 rounded hover:bg-gray-300 text-xs sm:text-sm"
        >
          ← Back
        </button>
        <h2 className="flex-1 min-w-0 text-sm sm:text-2xl font-bold text-blue-600 text-center truncate">
          Search Network by Customer ID
        </h2>
        <button
          onClick={() => setRecenterKey((k) => k + 1)}
          disabled={!tree.treeData}
          className="shrink-0 bg-blue-500 text-white px-2 sm:px-3 py-1 rounded hover:bg-blue-600 text-xs sm:text-sm disabled:opacity-50"
        >
          Recenter
        </button>
      </div>

      {/* Search bar */}
      <div className="flex items-center gap-2 px-2 sm:px-4 py-2 bg-white border-t border-gray-200 z-20">
        <input
          type="text"
          value={customerIDInput}
          onChange={(e) => setCustomerIDInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          placeholder="Enter Customer ID"
          className="flex-1 min-w-0 sm:flex-none sm:w-72 border border-blue-500 px-3 py-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
        />
        <button
          onClick={handleSearch}
          disabled={loading}
          className="shrink-0 bg-blue-600 text-white px-3 sm:px-4 py-2 rounded-lg hover:bg-blue-700 text-sm disabled:opacity-60"
        >
          <span className="sm:hidden">Show</span>
          <span className="hidden sm:inline">Show Network</span>
        </button>
        {tree.treeData && (
          <span className="shrink-0 text-xs sm:text-sm text-gray-600 whitespace-nowrap">
            Users:{' '}
            <span className="font-bold text-green-600">
              {networkCount === null ? '…' : networkCount}
            </span>
          </span>
        )}
      </div>

      {/* Full-screen tree area */}
      <div className="flex-1 relative bg-white">
        {loading && (
          <div className="absolute inset-0 flex justify-center items-center">
            <Loading />
          </div>
        )}
        {!loading && error && (
          <div className="absolute inset-0 flex justify-center items-center text-red-600 font-semibold px-4 text-center">
            {error}
          </div>
        )}
        {!loading && !error && !tree.treeData && (
          <div className="absolute inset-0 flex justify-center items-center text-gray-400 text-sm px-4 text-center">
            Enter a Customer ID to see their network
          </div>
        )}
        {!loading && !error && tree.treeData && (
          <TreeCanvas
            treeData={tree.treeData}
            expanded={tree.expanded}
            loadingIds={tree.loadingIds}
            onToggle={tree.toggleNode}
            recenterKey={recenterKey}
          />
        )}
      </div>
    </div>
  );
}
