/**
 * Shared pieces for the lazy-loading network graphs (Graph.jsx, Usergraph.jsx).
 * Only nodes the admin has opened are fetched and drawn, so large networks stay fast.
 */
import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react';
import Tree from 'react-d3-tree';

const API = import.meta.env.VITE_API_URL;
export const VIRTUAL_ROOT_ID = '__root__';

const truncate = (str = '', max = 18) => (str.length > max ? str.slice(0, max - 1) + '…' : str);

/* ---------------- hooks ---------------- */

export function useIsMobile(query = '(max-width: 640px)') {
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = (e) => setIsMobile(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return isMobile;
}

/** fetch() with the admin token; logs out on 401/403. Errors carry `.status`. */
export function useAuthFetch(onLogout) {
  return useCallback(async (path) => {
    const token = localStorage.getItem('token');
    if (!token) {
      onLogout();
      throw new Error('No token');
    }
    const response = await fetch(`${API}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401 || response.status === 403) {
      onLogout();
      throw new Error('Unauthorized');
    }
    if (!response.ok) {
      const err = new Error('Request failed');
      err.status = response.status;
      throw err;
    }
    return response.json();
  }, [onLogout]);
}

/**
 * State for a tree whose children are loaded on demand.
 * `roots` = [{ customerID, name, childCount }]
 */
export function useLazyTree(authFetch) {
  const [roots, setRoots] = useState(null);
  const [childrenCache, setChildrenCache] = useState({}); // id -> children[]
  const [expanded, setExpanded] = useState(() => new Set());
  const [loadingIds, setLoadingIds] = useState(() => new Set());

  const toggleNode = useCallback(async (id) => {
    if (expanded.has(id)) {
      setExpanded((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      return;
    }

    if (!childrenCache[id]) {
      if (loadingIds.has(id)) return;
      setLoadingIds((prev) => new Set(prev).add(id));
      try {
        const data = await authFetch(`/admin/tree/children/${encodeURIComponent(id)}`);
        setChildrenCache((prev) => ({ ...prev, [id]: data.children || [] }));
      } catch (err) {
        console.error('Error fetching children:', err);
        return;
      } finally {
        setLoadingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    }

    setExpanded((prev) => new Set(prev).add(id));
  }, [expanded, childrenCache, loadingIds, authFetch]);

  const treeData = useMemo(() => {
    if (!roots || roots.length === 0) return null;
    const seen = new Set(); // guards against cycles in bad data

    const build = (node) => {
      const id = node.customerID;
      seen.add(id);
      const kids = expanded.has(id) ? childrenCache[id] : null;
      return {
        name: node.name,
        attributes: { id, count: node.childCount },
        children: kids ? kids.filter((k) => !seen.has(k.customerID)).map(build) : undefined,
      };
    };

    if (roots.length === 1) return build(roots[0]);
    return {
      name: 'Network',
      attributes: { id: VIRTUAL_ROOT_ID, count: roots.length },
      children: roots.map(build),
    };
  }, [roots, childrenCache, expanded]);

  const reset = useCallback((newRoots = null) => {
    setRoots(newRoots);
    setChildrenCache({});
    setExpanded(new Set());
    setLoadingIds(new Set());
  }, []);

  return {
    roots, setRoots,
    childrenCache, setChildrenCache,
    expanded, setExpanded,
    loadingIds,
    toggleNode,
    treeData,
    reset,
  };
}

/* ---------------- node ---------------- */

function renderNode({ nodeDatum, hierarchyPointNode, onToggle, expanded, loadingIds, focusId, focusPosRef, compact }) {
  const { id, count } = nodeDatum.attributes || {};
  const isVirtual = id === VIRTUAL_ROOT_ID;
  const clickable = count > 0 && !isVirtual;
  const isFocused = id === focusId;

  if (isFocused) {
    focusPosRef.current = { x: hierarchyPointNode.x, y: hierarchyPointNode.y };
  }

  const r = compact ? 15 : 18;
  const labelY = r + (isFocused ? 28 : 20);
  const fill = isVirtual ? '#1E40AF' : count > 0 ? '#2563EB' : '#9CA3AF';

  return (
    <g onClick={() => clickable && onToggle(id)} style={{ cursor: clickable ? 'pointer' : 'default' }}>
      {/* larger invisible hit area for touch */}
      <circle r={r + 12} fill="transparent" stroke="none" />
      {isFocused && <circle r={r + 10} fill="#FDE68A" stroke="#F59E0B" strokeWidth={3} />}
      <circle r={r} fill={fill} stroke="#fff" strokeWidth={3} />
      {clickable && (
        <text
          textAnchor="middle"
          dy="0.35em"
          fill="#fff"
          stroke="none"
          style={{ fontSize: compact ? 16 : 18, fontWeight: 700, pointerEvents: 'none' }}
        >
          {loadingIds.has(id) ? '…' : expanded.has(id) ? '−' : '+'}
        </text>
      )}
      <text
        textAnchor="middle"
        y={labelY}
        fill="#111827"
        stroke="none"
        style={{ fontSize: compact ? 12 : 14, fontWeight: 600 }}
      >
        {truncate(nodeDatum.name, compact ? 14 : 18)}
      </text>
      {!isVirtual && (
        <text
          textAnchor="middle"
          y={labelY + (compact ? 15 : 18)}
          fill="#6B7280"
          stroke="none"
          style={{ fontSize: compact ? 10 : 11 }}
        >
          {id}{count > 0 ? ` · ${count}` : ''}
        </text>
      )}
    </g>
  );
}

/* ---------------- canvas ---------------- */

/**
 * Full-size tree area. Fills its parent (parent must have a height).
 * - `recenterKey`: change it to reset pan/zoom.
 * - `focusId` + `focusRequest`: bump `focusRequest` to pan/zoom onto `focusId`.
 */
export function TreeCanvas({
  treeData,
  expanded,
  loadingIds,
  onToggle,
  focusId = null,
  focusRequest = 0,
  recenterKey = 0,
}) {
  const containerRef = useRef(null);
  const focusPosRef = useRef(null);
  const handledFocusRef = useRef(0);
  const isMobile = useIsMobile();

  const nodeSize = useMemo(
    () => (isMobile ? { x: 140, y: 120 } : { x: 200, y: 140 }),
    [isMobile]
  );
  const separation = useMemo(() => ({ siblings: 1, nonSiblings: 1.3 }), []);
  const scaleExtent = useMemo(() => ({ min: 0.1, max: 2 }), []);
  const defaultZoom = isMobile ? 0.8 : 0.9;

  const [view, setView] = useState(null);
  const [treeKey, setTreeKey] = useState(0);

  // Initial / reset view: top node centered horizontally
  useLayoutEffect(() => {
    const width = containerRef.current?.clientWidth || window.innerWidth;
    setView({ translate: { x: width / 2, y: 60 }, zoom: defaultZoom });
    setTreeKey((k) => k + 1);
  }, [recenterKey, defaultZoom]);

  // Center on the focused node after the render that contains it
  useEffect(() => {
    if (focusRequest === handledFocusRef.current) return;
    handledFocusRef.current = focusRequest;
    if (!focusPosRef.current || !containerRef.current) return;

    const zoom = isMobile ? 0.9 : 1;
    const { x, y } = focusPosRef.current;
    const { clientWidth, clientHeight } = containerRef.current;
    setView((prev) => {
      const translate = { x: clientWidth / 2 - x * zoom, y: clientHeight / 2 - y * zoom };
      // react-d3-tree only re-applies an unchanged translate if it differs; nudge it
      if (prev && prev.translate.x === translate.x && prev.translate.y === translate.y) {
        translate.x += 0.01;
      }
      return { translate, zoom };
    });
  }, [focusRequest, treeData, isMobile]);

  const renderCustomNodeElement = useCallback(
    (props) =>
      renderNode({ ...props, onToggle, expanded, loadingIds, focusId, focusPosRef, compact: isMobile }),
    [onToggle, expanded, loadingIds, focusId, isMobile]
  );

  // Cleared each render; set again by the focused node if it's drawn
  focusPosRef.current = null;

  return (
    <div ref={containerRef} className="absolute inset-0 touch-none">
      {view && treeData && (
        <Tree
          key={treeKey}
          data={treeData}
          orientation="vertical"
          translate={view.translate}
          zoom={view.zoom}
          pathFunc="elbow"
          nodeSize={nodeSize}
          separation={separation}
          collapsible={false}
          renderCustomNodeElement={renderCustomNodeElement}
          scaleExtent={scaleExtent}
        />
      )}
      <p className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[10px] sm:text-xs text-gray-400 pointer-events-none whitespace-nowrap">
        {isMobile
          ? 'Tap a node to open · Pinch to zoom · Drag to move'
          : 'Click a node to show / hide its referrals · Scroll to zoom · Drag to move'}
      </p>
    </div>
  );
}
