
import React, { useEffect, useState } from "react";
import Button from "../shared/Button";
import { useDispatch, useSelector } from "react-redux";
import generateBulkPrintInvoice from "./generateBulkPrint";
import {
  selectBulkOrder,
  updateBulkOrder,
} from "@/app/redux/slices/bulkSlice";
import { IoPrintOutline } from "react-icons/io5";
import { selectAllOrder } from "@/app/redux/slices/allOrder";
import { notifications } from "@mantine/notifications";
import { updateOrderStatusGur } from "@/admin/utils/helpers";
import { db } from "@/app/utils/firebase";
import { selectUser } from "@/app/redux/slices/authSlice";
import generateBulkPrintStickers from "./generateBulkSticker";
import ExportCSVGur from "../shared/ExportCSVGur";
import generatePdfSummary from "./pdfOrderSummary";

const OrderDropDownload = () => {
  const [orders, setOrders] = useState(
    useSelector(selectAllOrder)
  );

  const [bulkOrder, setBulkOrder] = useState(
    useSelector(selectAllOrder)
  );

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");

  const bulkOrders = useSelector(selectBulkOrder);
  const allOrders = useSelector(selectAllOrder);
  const dispatch = useDispatch();
  const user = useSelector(selectUser);

  console.log(bulkOrder);

  useEffect(() => {
    const fetchOrders = async () => {
      setOrders(allOrders);
    };

    fetchOrders();
  }, [allOrders]);

  useEffect(() => {
    setBulkOrder(bulkOrders);
  }, [bulkOrders]);

  // Bulk Invoice
  const BulkAction = async () => {
    setLoading(true);
    setBulkOrder(bulkOrders);

    if (!!bulkOrder.length && !loading) {
      generateBulkPrintInvoice(bulkOrder);
    } else {
      notifications.show({
        title: "Bulk Print Failed. Orders(0)",
        message:
          "An error occurred! Please select pending orders.",
        color: "red",
        autoClose: 3000,
      });
    }

    setTimeout(() => {
      setLoading(false);
    }, 1000);
  };

  // Order Summary
  const OrderSummery = async () => {
    setLoading(true);
    setBulkOrder(bulkOrders);

    if (!!bulkOrder.length && !loading) {
      generatePdfSummary(bulkOrder);
    } else {
      notifications.show({
        title: "Summery Print Failed. Orders(0)",
        message:
          "An error occurred! Please select pending orders.",
        color: "red",
        autoClose: 3000,
      });
    }

    setTimeout(() => {
      setLoading(false);
    }, 1000);
  };

  // Bulk Sticker
  const BulkSticker = async () => {
    setLoading(true);
    setBulkOrder(bulkOrders);

    if (!!bulkOrder.length && !loading) {
      generateBulkPrintStickers(bulkOrder);
    } else {
      notifications.show({
        title: "Bulk Print Failed. Orders(0)",
        message:
          "An error occurred! Please select pending orders.",
        color: "red",
        autoClose: 3000,
      });
    }

    setTimeout(() => {
      setLoading(false);
    }, 1000);
  };

  // Select Status
  const selectStatus = async (e) => {
    e.preventDefault();

    const statusFilter = e.target.value;

    setStatus(statusFilter);
  };

  // Bulk Status Change
  const ChangeToStatus = async () => {
    setLoading(true);

    try {
      bulkOrder.map((item, i) => {
        const sucess = updateOrderStatusGur(
          db,
          item.id,
          item,
          status
        );

        if (!sucess) {
          notifications.show({
            title: "Status Update Failed",
            message:
              "An error occurred while updating the status.",
            color: "red",
            autoClose: 5000,
          });
        }
      });
    } catch (error) {
      notifications.show({
        title: "Status Update Failed",
        message:
          "An error occurred while updating the status.",
        color: "red",
        autoClose: 5000,
      });
    } finally {
      notifications.show({
        title: "Status Updated Successfully",
        message: `Bulk Order status changed to ${status}.`,
        color: "blue",
      });
    }

    setLoading(false);
  };

  // Update Status on Firebase
  const updateStatus = async (order, newStatus) => {
    const success = await updateOrderStatusGur(
      db,
      order.id,
      order,
      newStatus
    );

    if (success) {
      notifications.show({
        title: "Status Updated Successfully",
        message: `Order #${order.id} status changed to ${newStatus}.`,
        color: "blue",
        autoClose: 4000,
      });

      close();
    } else {
      notifications.show({
        title: "Status Update Failed",
        message:
          "An error occurred while updating the status.",
        color: "red",
        autoClose: 5000,
      });
    }
  };

  // Shared Button Alignment Styles
  const buttonAlignment = `
    !flex
    !flex-row
    !items-center
    !justify-center
    !gap-2
    !h-11
    !py-0
    !leading-none
    !text-center
    [&_span]:!leading-none
    [&_svg]:!shrink-0
    [&_svg]:!align-middle
  `;

  const printButtonStyle = `
    ${buttonAlignment}
    !w-full
    !rounded-lg
    !border
    !border-indigo-200
    !bg-white
    !text-sm
    !font-semibold
    !text-indigo-700
    shadow-sm
    transition-all
    duration-200
    hover:!border-indigo-400
    hover:!bg-indigo-50
  `;

  return (
    <div className="mb-5 min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">

      {/* ================= HEADER ================= */}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">

        <div className="flex items-center gap-3">

          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <IoPrintOutline size={22} />
          </div>

          <div>
            <h2 className="text-base font-bold text-slate-800">
              Bulk Order Actions
            </h2>

            <p className="mt-0.5 text-xs text-slate-500">
              Manage order status, printing and exports
            </p>
          </div>

        </div>

        <span className="inline-flex items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs font-semibold leading-none text-indigo-700">
          {bulkOrder.length} Selected Orders
        </span>

      </div>

      {/* ================= ACTION CONTAINER ================= */}

      <div className="grid grid-cols-1 gap-5 p-5 xl:grid-cols-2">

        {/* ================= STATUS CHANGE ================= */}

        <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-4">

          <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-700">
            Update Order Status
          </h3>

          <p className="mb-4 text-xs text-slate-400">
            Change status for selected orders
          </p>

          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">

            <select
              className="block h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-0 text-sm font-medium leading-normal text-slate-700 outline-none transition-all duration-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              id="roleItem"
              name="roleItem"
              onChange={(e) => selectStatus(e)}
            >
              <option>Status Change to</option>

              <option value="pending">
                Change status to Pending
              </option>

              <option value="processing">
                Change status to Processing
              </option>

              <option value="shipped">
                Change status to Shipped
              </option>

              <option value="delivered">
                Change status to Delivered
              </option>

              <option value="hold">
                Change status to Hold
              </option>

              <option value="cancelled">
                Change status to Cancelled
              </option>
            </select>

            {/* Apply Button */}

            <Button
              onClick={() => ChangeToStatus()}
              disabled={loading}
              loading={loading}
              title="Apply"
              className={`
                ${buttonAlignment}
                !w-full
                shrink-0
                !rounded-lg
                !bg-indigo-600
                !px-6
                !text-sm
                !font-semibold
                !text-white
                shadow-sm
                transition-all
                duration-200
                hover:!bg-indigo-700
                sm:!w-auto
              `}
            />

          </div>

        </div>

        {/* ================= PRINT & EXPORT ================= */}

        <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-4">

          <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-700">
            Print &amp; Export
          </h3>

          <p className="mb-4 text-xs text-slate-400">
            Generate documents for selected orders
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

            {/* Bulk Sticker */}

            <div className="min-w-0">

              <Button
                onClick={() => BulkSticker()}
                disabled={loading}
                loading={loading}
                title="Bulk Sticker"
                className={printButtonStyle}
                icon={<IoPrintOutline size={18} />}
              />

            </div>

            {/* Bulk Print */}

            <div className="min-w-0">

              <Button
                onClick={() => BulkAction()}
                disabled={loading}
                loading={loading}
                title="Bulk Print"
                className={printButtonStyle}
                icon={<IoPrintOutline size={18} />}
              />

            </div>

            {/* Order Summary */}

            <div className="min-w-0">

              <Button
                onClick={() => OrderSummery()}
                disabled={loading}
                loading={loading}
                title="Order Summary"
                className={printButtonStyle}
                icon={<IoPrintOutline size={18} />}
              />

            </div>

            {/* CSV Export */}

            <div
              className="
                min-w-0
                [&_button]:!flex
                [&_button]:!flex-row
                [&_button]:!items-center
                [&_button]:!justify-center
                [&_button]:!gap-2
                [&_button]:!h-11
                [&_button]:!w-full
                [&_button]:!py-0
                [&_button]:!leading-none
                [&_button]:!rounded-lg
                [&_button]:!border
                [&_button]:!border-emerald-200
                [&_button]:!bg-emerald-50
                [&_button]:!text-emerald-700
                [&_button]:!text-sm
                [&_button]:!font-semibold
                [&_button_span]:!leading-none
                [&_button_svg]:!shrink-0
                [&_button:hover]:!bg-emerald-100
              "
            >
              <ExportCSVGur />
            </div>

          </div>

        </div>

      </div>

    </div>
  );
};

export default OrderDropDownload;
