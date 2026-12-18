import { Tooltip } from 'antd';
import React from 'react';

/**
 * Thin compatibility wrapper around antd 6's Tooltip.
 *
 * Pre-v0.94.20 this component talked to rc-tooltip directly to backport antd
 * v6's arrow-alignment behavior onto the antd v4 stack. After the antd 6
 * upgrade the built-in Tooltip already provides that behavior, so the wrapper
 * only translates the legacy prop names used by retained Hippo call sites.
 */
export type TooltipV6Placement =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'topLeft'
  | 'topRight'
  | 'bottomLeft'
  | 'bottomRight'
  | 'leftTop'
  | 'leftBottom'
  | 'rightTop'
  | 'rightBottom';

export interface TooltipV6Props {
  title?: React.ReactNode;
  overlay?: React.ReactNode;
  placement?: TooltipV6Placement;
  trigger?: 'hover' | 'click' | 'focus' | 'contextMenu';
  visible?: boolean;
  open?: boolean;
  onVisibleChange?: (visible: boolean) => void;
  onOpenChange?: (visible: boolean) => void;
  overlayClassName?: string;
  className?: string;
  arrowEdgeInset?: number;
  getPopupContainer?: (node: HTMLElement) => HTMLElement;
  children: React.ReactElement;
}

export const TooltipV6 = React.forwardRef<any, TooltipV6Props>(
  (
    {
      title,
      overlay,
      visible,
      open,
      onVisibleChange,
      onOpenChange,
      overlayClassName,
      trigger,
      placement,
      getPopupContainer,
      children,
      ...rest
    },
    ref
  ) => {
    const controlled = open ?? visible;
    return (
      <Tooltip
        ref={ref}
        title={title ?? overlay}
        open={controlled}
        onOpenChange={onOpenChange ?? onVisibleChange}
        placement={placement}
        trigger={trigger}
        getPopupContainer={getPopupContainer}
        classNames={overlayClassName ? { root: overlayClassName } : undefined}
        {...rest}
      >
        {children}
      </Tooltip>
    );
  }
);

TooltipV6.displayName = 'TooltipV6';

export default TooltipV6;
