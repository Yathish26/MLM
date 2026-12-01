import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Loading from '../smallcomponents/Loading';
import { TreeCanvas, useAuthFetch, useLazyTree } from './networkTree';

export default function Graph() {
  const navigate = useNavigate();

  const handleLogout = useCallback(() => {
    localStorage.removeItem('token');
    navigate('/admin');
  }, [navigate]);

  const authFetch = useAuthFetch(handleLogout);
  const tree = useLazyTree(authFetch);
  const { setRoots, setChildrenCache, setExpanded } = tree;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [recenterKey, setRecenterKey] = useState(0);

  // Search
  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState(null); // null = dropdown closed
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [focusId, setFocusId] = useState(null);
  const [focusRequest, setFocusRequest] = useState(0);

  // Initial load: only the top node(s)
  useEffect(() => {
    authFetch('/admin/tree/roots')
      .then((data) => setRoots(data.roots || []))
      .catch((err) => {
        console.error('Error fetching tree roots:', err);
        setError('An error occurred while fetching data');
      })
      .finally(() => setLoading(false));
  }, [authFetch, setRoots]);

  /** Expand every ancestor of `customerID`, then center on it. */
  const revealCustomer = useCallback(async (customerID) => {
    setSearchResults(null);
    setSearchError('');
    setSearching(true);
    try {
      const { path, childrenByParent } = await authFetch(
        `/admin/tree/path/${encodeURIComponent(customerID)}`
      );
      setChildrenCache((prev) => ({ ...prev, ...childrenByParent }));
      setExpanded((prev) => {
        const next = new Set(prev);
        path.slice(0, -1).forEach((id) => next.add(id));
        return next;
      });
      setFocusId(customerID);
      setFocusRequest((n) => n + 1);
    } catch (err) {
      console.error('Error revealing customer:', err);
      setSearchError(err.status === 404 ? 'Customer not found' : 'Could not open that customer');
    } finally {
      setSearching(false);
    }
  }, [authFetch, setChildrenCache, setExpanded]);

  const handleSearch = async () => {
    const query = searchInput.trim();
    if (!query) return;

    setSearching(true);
    setSearchError('');
    setSearchResults(null);
    try {
      const params = new URLSearchParams({ search: query, limit: 10 });
      const data = await authFetch(`/admin/sheet/paginated?${params}`);
      const matches = data.customers || [];

      if (matches.length === 0) {
        setSearchError('No customer found');
        setSearching(false);
      } else if (matches.length === 1) {
        await revealCustomer(matches[0].customerID);
      } else {
        setSearchResults(matches);
        setSearching(false);
      }
    } catch (err) {
      console.error('Search error:', err);
      setSearchError('Search failed');
      setSearching(false);
    }
  };

  const collapseAll = () => {
    setExpanded(new Set());
    setFocusId(null);
    setRecenterKey((k) => k + 1);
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
          Hope Community Welfare Network
        </h2>
        <div className="shrink-0 flex gap-1 sm:gap-2">
          <button
            onClick={() => setRecenterKey((k) => k + 1)}
            className="bg-blue-500 text-white px-2 sm:px-3 py-1 rounded hover:bg-blue-600 text-xs sm:text-sm"
          >
            Recenter
          </button>
          <button
            onClick={collapseAll}
            className="bg-green-500 text-white px-2 sm:px-3 py-1 rounded hover:bg-green-600 text-xs sm:text-sm"
          >
            <span className="sm:hidden">Collapse</span>
            <span className="hidden sm:inline">Collapse all</span>
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="relative flex items-center gap-2 px-2 sm:px-4 py-2 bg-white border-t border-gray-200 z-20">
        <input
          type="text"
          placeholder="Search by Name, ID or Mobile"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSearch();
            if (e.key === 'Escape') setSearchResults(null);
          }}
          className="flex-1 min-w-0 p-2 border border-gray-300 rounded-md text-sm"
        />
        <button
          onClick={handleSearch}
          disabled={searching}
          className="shrink-0 bg-green-500 text-white px-3 sm:px-4 py-2 rounded hover:bg-green-600 text-sm disabled:opacity-60"
        >
          {searching ? '…' : 'Search'}
        </button>

        {searchError && (
          <span className="absolute left-2 sm:left-4 top-full mt-1 bg-red-50 text-red-600 text-xs px-2 py-1 rounded shadow">
            {searchError}
          </span>
        )}

        {searchResults && (
          <ul className="absolute left-2 right-2 sm:left-4 sm:right-4 top-full mt-1 max-h-72 overflow-y-auto bg-white border border-gray-200 rounded-md shadow-lg">
            {searchResults.map((c) => (
              <li key={c.customerID}>
                <button
                  onClick={() => revealCustomer(c.customerID)}
                  className="w-full text-left px-3 py-2 hover:bg-blue-50 text-sm flex flex-col sm:flex-row sm:justify-between sm:gap-4"
                >
                  <span className="font-medium text-gray-800 truncate">{c.name}</span>
                  <span className="text-gray-500 text-xs sm:text-sm">{c.customerID} · {c.mobile}</span>
                </button>
              </li>
            ))}
            <li className="px-3 py-1 text-xs text-gray-400 border-t">
              Showing first {searchResults.length} matches — refine your search to narrow down
            </li>
          </ul>
        )}
      </div>

      {/* Full-screen tree area */}
      <div className="flex-1 relative bg-white" onClick={() => setSearchResults(null)}>
        {loading && (
          <div className="absolute inset-0 flex justify-center items-center">
            <Loading />
          </div>
        )}
        {!loading && error && (
          <div className="absolute inset-0 flex justify-center items-center text-red-600 px-4 text-center">
            <div className="text-lg font-semibold">Error: {error}</div>
          </div>
        )}
        {!loading && !error && tree.treeData && (
          <TreeCanvas
            treeData={tree.treeData}
            expanded={tree.expanded}
            loadingIds={tree.loadingIds}
            onToggle={tree.toggleNode}
            focusId={focusId}
            focusRequest={focusRequest}
            recenterKey={recenterKey}
          />
        )}
      </div>
    </div>
  );
}
