// Shows its content with a short rise the first time it scrolls into view. Without
// IntersectionObserver (old browsers, tests) the content is simply shown.
import { useEffect, useRef, useState } from 'react';
import { cx } from '../../components/ui/index.jsx';

export default function Reveal({ as: Tag = 'div', stagger, className, children, ...props }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return undefined;
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setShown(true);
        io.disconnect(); // once is enough: content must not vanish again on scroll back
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return <Tag ref={ref} className={cx('reveal', stagger && 'reveal-stagger', shown && 'is-shown', className)} {...props}>{children}</Tag>;
}
