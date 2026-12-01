import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Loading from '../smallcomponents/Loading';

const PAGE_SIZE = 50;

/**
 * Memoized Table Row Component for performance.
 * Only the row being edited receives `editedData`, so typing in one row
 * doesn't re-render every other row.
 */
const UserRow = React.memo(function UserRow({
  user,
  index,
  isEditing,
  editedData,
  control,
  onEdit,
  onSave,
  onCancel,
  onDelete,
  setEditedData,
}) {
  const field = (key) => (
    <input
      type="text"
      value={editedData[key] ?? ''}
      onChange={(e) => setEditedData((prev) => ({ ...prev, [key]: e.target.value }))}
      className="border p-2 rounded w-full"
    />
  );

  return (
    <tr
      className={`border-b border-gray-200 hover:bg-gray-100 ${index % 2 === 0 ? "bg-gray-50" : ""}`}
    >
      <td className="py-3 px-6 text-left">{index + 1}</td>
      <td className="py-3 px-6 text-left">{isEditing ? field('name') : user.name}</td>
      <td className="py-3 px-6 text-left">{user.customerID}</td>
      <td className="py-3 px-6 text-left">
        {isEditing && control ? field('referenceId') : user.referenceId}
      </td>
      <td className="py-3 px-6 text-left">
        {isEditing ? field('referenceCustomer') : user.referenceCustomer}
      </td>
      <td className="py-3 px-6 text-left">{isEditing ? field('place') : user.place}</td>
      <td className="py-3 px-6 text-left">{isEditing ? field('mobile') : user.mobile}</td>
      <td className="py-3 px-6 text-left">
        {isEditing ? field('child1') : user.child1 || "N/A"}
      </td>
      <td className="py-3 px-6 text-left">
        {isEditing ? field('child2') : user.child2 || "N/A"}
      </td>
      <td className="py-3 px-6 text-left">{isEditing ? field('password') : user.password}</td>
      <td className="py-3 px-6 text-left">{user.joinedDate || "N/A"}</td>
      <td className="py-3 px-6 text-left flex gap-2">
        {isEditing ? (
          <>
            <button
              onClick={onSave}
              className="bg-green-500 text-white py-1 px-3 rounded hover:bg-green-600"
            >
              Save
            </button>
            <button
              onClick={onCancel}
              className="bg-gray-500 text-white py-1 px-3 rounded hover:bg-gray-600"
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => onEdit(user)}
              className="bg-blue-500 text-white py-1 px-3 rounded hover:bg-blue-600"
            >
              Edit
            </button>
            {control &&
              <button
                onClick={() => onDelete(user.customerID)}
                className="bg-red-500 text-white py-1 px-3 rounded hover:bg-red-600"
              >
                Delete
              </button>}
          </>
        )}
      </td>
    </tr>
  );
});

const EMPTY = {};

export default function Sheet() {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [matched, setMatched] = useState(0);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [control] = useState(() => localStorage.getItem('control') === 'yes');
  const [editRow, setEditRow] = useState(null);
  const [editedData, setEditedData] = useState({});
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const abortRef = useRef(null);
  const loadingRef = useRef(false);
  const sentinelRef = useRef(null);

  const handleLogout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('control');
    navigate('/admin');
  }, [navigate]);

  /**
   * Fetch one page. `cursor = null` means "start over" (first page / new search).
   */
  const fetchPage = useCallback(async (cursor, query) => {
    const token = localStorage.getItem('token');
    if (!token) return handleLogout();

    // Cancel any in-flight request (e.g. an older search still loading)
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    loadingRef.current = true;
    setLoading(true);
    setError('');

    const params = new URLSearchParams({ limit: PAGE_SIZE });
    if (cursor) params.set('cursor', cursor);
    if (query) params.set('search', query);

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/admin/sheet/paginated?${params}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) handleLogout();
        throw new Error('Failed to fetch data');
      }

      const data = await response.json();

      setUsers((prev) => (cursor ? [...prev, ...data.customers] : data.customers));
      setNextCursor(data.nextCursor);
      setHasMore(data.hasMore);
      if (!cursor) {
        setTotal(data.total ?? 0);
        setMatched(data.matched ?? 0);
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Error:', err);
      setError('Failed to load users.');
      setHasMore(false);
    } finally {
      if (abortRef.current === controller) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [handleLogout]);

  // Reset & load first page whenever the search query changes (and on mount)
  useEffect(() => {
    setUsers([]);
    setNextCursor(null);
    setHasMore(true);
    setEditRow(null);
    setEditedData({});
    fetchPage(null, searchQuery);
  }, [searchQuery, fetchPage]);

  // Abort pending request on unmount
  useEffect(() => () => abortRef.current?.abort(), []);

  // Infinite scroll: load next page when the sentinel becomes visible
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loadingRef.current && nextCursor) {
          fetchPage(nextCursor, searchQuery);
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, nextCursor, searchQuery, fetchPage]);

  const handleSearch = () => setSearchQuery(searchInput.trim());

  const handleDelete = useCallback(async (customerId) => {
    const token = localStorage.getItem('token');
    if (!token) return handleLogout();

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/admin/deleteuser/${customerId}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (!response.ok) throw new Error('Failed to delete user');

      setUsers((prev) => prev.filter((u) => u.customerID !== customerId));
      setTotal((t) => Math.max(t - 1, 0));
      setMatched((m) => Math.max(m - 1, 0));
    } catch (error) {
      console.error('Error:', error);
    }
  }, [handleLogout]);

  const handleEdit = useCallback((user) => {
    setEditRow(user.customerID);
    setEditedData(user);
  }, []);

  const handleSave = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) return handleLogout();

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/admin/updateuser/${editRow}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(editedData),
        }
      );

      if (!response.ok) throw new Error('Failed to update user');

      const updated = await response.json();
      setUsers((prev) =>
        prev.map((u) =>
          u.customerID === editRow
            ? { ...updated.customer, joinedDate: u.joinedDate }
            : u
        )
      );
      setEditRow(null);
      setEditedData({});
    } catch (error) {
      console.error('Error:', error);
    }
  }, [editRow, editedData, handleLogout]);

  const handleCancel = useCallback(() => {
    setEditRow(null);
    setEditedData({});
  }, []);

  const isInitialLoad = loading && users.length === 0;

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4">
      <h2 className='text-xl font-bold text-gray-700 text-center py-4'>Users List Sheet</h2>
      <div className="w-full max-w-6xl bg-white shadow-md rounded-lg">
        <div className="flex flex-col md:flex-row md:justify-between items-center p-4 w-full gap-4">
          {/* Left Buttons Group */}
          <div className="flex flex-wrap justify-center md:justify-start gap-2 w-full md:w-auto">
            <Link to="/admin/addusers">
              <button className="bg-green-500 text-white p-2 rounded hover:bg-green-600">
                <img className="w-6 h-6" src="/svg/add.svg" alt="Add" />
              </button>
            </Link>
            <Link to="/admin/epin">
              <button className="bg-green-500 text-white p-2 rounded hover:bg-green-600">
                <img className="w-6 h-6" src="/svg/pin.svg" alt="Epin" />
              </button>
            </Link>
            <Link to="/admin/paysheet">
              <button className="bg-green-500 text-white p-2 rounded hover:bg-green-600">
                <img className="w-6 h-6" src="/svg/bill.svg" alt="Paysheet" />
              </button>
            </Link>
          </div>
          {/* Right Buttons Group */}
          <div className="flex flex-wrap justify-center md:justify-end gap-2 w-full md:w-auto">
            <Link to="/admin/newnetwork">
              <button className="bg-yellow-500 text-white p-2 rounded hover:bg-yellow-600">
                <img className="w-6 h-6" src="/svg/network.svg" alt="Network" />
              </button>
            </Link>
            <Link to="/admin/usernetwork">
              <button className="bg-blue-500 text-white p-2 rounded hover:bg-blue-600">
                <img className="w-6 h-6" src="/svg/network.svg" alt="User Network" />
              </button>
            </Link>
            <Link to="/admin/network">
              <button className="bg-green-500 text-white p-2 rounded hover:bg-green-600">
                <img className="w-6 h-6" src="/svg/network.svg" alt="Network" />
              </button>
            </Link>
            <button onClick={handleLogout} className="bg-green-500 text-white p-2 rounded hover:bg-green-600">
              <img className="w-6 h-6" src="/svg/logout.svg" alt="Logout" />
            </button>
          </div>
        </div>
        <div className="w-full">
          <div className=" w-fit bg-white border m-8 border-gray-300 rounded-lg shadow-md p-6">
            <h2 className="text-xl font-semibold text-gray-800 mb-4">Total Users</h2>
            <p className="text-4xl font-bold text-green-500">{total}</p>
            {searchQuery && (
              <p className="text-sm text-gray-500 mt-2">{matched} matching "{searchQuery}"</p>
            )}
          </div>
        </div>
        {/* Search Input */}
        <div className="flex p-4 items-center w-full gap-2">
          <input
            type="text"
            placeholder="Search by Name, ID or Mobile"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSearch();
            }}
            className="w-full p-2 border border-gray-300 rounded-md"
          />
          <button
            onClick={handleSearch}
            className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600"
          >
            Search
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] table-auto border-collapse">
            <thead>
              <tr className="bg-gray-200 text-gray-600 uppercase text-sm leading-normal">
                <th className="py-3 px-6 text-left">S/N</th>
                <th className="py-3 px-6 text-left">Name</th>
                <th className="py-3 px-6 text-left">Customer ID</th>
                <th className="py-3 px-6 text-left">Reference ID</th>
                <th className="py-3 px-6 text-left">Reference Customer</th>
                <th className="py-3 px-6 text-left">Place</th>
                <th className="py-3 px-6 text-left">Mobile Number</th>
                <th className="py-3 px-6 text-left">Child 1</th>
                <th className="py-3 px-6 text-left">Child 2</th>
                <th className="py-3 px-6 text-left">Password</th>
                <th className="py-3 px-6 text-left">Joined</th>
                <th className="py-3 px-6 text-left">Actions</th>
              </tr>
            </thead>
            <tbody className="text-gray-600 text-sm font-light">
              {users.map((user, index) => {
                const isEditing = editRow === user.customerID;
                return (
                  <UserRow
                    key={user.customerID}
                    user={user}
                    index={index}
                    isEditing={isEditing}
                    editedData={isEditing ? editedData : EMPTY}
                    control={control}
                    onEdit={handleEdit}
                    onSave={isEditing ? handleSave : undefined}
                    onCancel={handleCancel}
                    onDelete={handleDelete}
                    setEditedData={setEditedData}
                  />
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Status / infinite-scroll sentinel */}
        <div ref={sentinelRef} className="w-full flex flex-col items-center justify-center py-6">
          {isInitialLoad && <Loading />}
          {loading && users.length > 0 && (
            <p className="text-gray-500 text-sm">Loading more...</p>
          )}
          {!loading && error && (
            <button
              onClick={() => fetchPage(users.length ? nextCursor : null, searchQuery)}
              className="text-red-500 text-sm underline"
            >
              {error} Retry
            </button>
          )}
          {!loading && !error && users.length === 0 && (
            <p className="text-gray-500 text-sm">No users found.</p>
          )}
          {!loading && !error && !hasMore && users.length > 0 && (
            <p className="text-gray-400 text-sm">All {users.length} users loaded</p>
          )}
        </div>
      </div>
    </div>
  );
}
