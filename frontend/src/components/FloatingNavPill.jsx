import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

const NAV_ITEMS = [
  { id: 'interview', label: 'Interview' },
  { id: 'reminders', label: 'Reminders' },
  { id: 'chat', label: 'Chat' },
  { id: 'talk', label: 'Talk' },
  { id: 'memory', label: 'Memory' },
  { id: 'settings', label: 'Settings' },
];

export default function FloatingNavPill({
  activeSection,
  onSelectSection,
}) {
  const activeId = activeSection;

  const navRef = useRef(null);
  const indicatorRef = useRef(null);
  const itemRefs = useRef({});
  const hasInitializedRef = useRef(false);

  const [navRadius, setNavRadius] = useState(50);
  const [itemRadius, setItemRadius] = useState(25);

  const syncIndicator = useCallback((animate = false) => {
    const target = itemRefs.current[activeId];
    const indicator = indicatorRef.current;
    if (!target || !indicator) return;

    const props = {
      x: target.offsetLeft,
      y: target.offsetTop,
      width: target.offsetWidth,
      height: target.offsetHeight,
    };

    if (!animate) {
      gsap.set(indicator, { ...props, opacity: 1 });
    } else {
      gsap.to(indicator, {
        ...props,
        duration: 0.3,
        ease: 'power3.out',
        overwrite: 'auto',
      });
    }
  }, [activeId]);

  useEffect(() => {
    const updateLayout = () => {
      if (navRef.current) {
        setNavRadius(navRef.current.offsetHeight / 2);
      }
      const firstBtn = itemRefs.current[NAV_ITEMS[0].id];
      if (firstBtn) {
        setItemRadius(firstBtn.offsetHeight / 2);
      }
      syncIndicator(false);
    };

    updateLayout();
    const ro = new ResizeObserver(updateLayout);
    if (navRef.current) ro.observe(navRef.current);
    Object.values(itemRefs.current).forEach((el) => {
      if (el) ro.observe(el);
    });
    document.fonts?.ready?.then(updateLayout);
    return () => ro.disconnect();
  }, [syncIndicator]);

  useGSAP(
    () => {
      if (!hasInitializedRef.current) {
        hasInitializedRef.current = true;
        syncIndicator(false);
      } else {
        syncIndicator(true);
      }
    },
    { scope: navRef, dependencies: [activeId, syncIndicator] }
  );

  const handleClick = (id) => {
    onSelectSection?.(id);
  };

  return (
    <div className="pointer-events-none flex shrink-0 justify-center px-4 py-3">
      <nav
        ref={navRef}
        aria-label="Primary navigation"
        style={{ borderRadius: navRadius }}
        className="pointer-events-auto relative inline-flex w-max select-none items-center border border-[#3a2229] bg-[#191114]/95 p-[5px] shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md"
      >
        <div
          ref={indicatorRef}
          aria-hidden="true"
          style={{ borderRadius: itemRadius }}
          className="pointer-events-none absolute top-0 left-0 z-0 bg-[#f5eded] opacity-0 shadow-sm"
        />

        {NAV_ITEMS.map(({ id, label }) => {
          const isActive = activeId === id;
          return (
            <button
              key={id}
              ref={(el) => {
                if (el) itemRefs.current[id] = el;
              }}
              type="button"
              onClick={() => handleClick(id)}
              className="relative z-10 cursor-pointer px-[18px] py-[8px] text-[13.5px] font-medium tracking-[-0.015em] transition-colors duration-300"
              style={{
                color: isActive ? '#080708' : '#b89ea4',
                borderRadius: itemRadius,
              }}
            >
              {label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
