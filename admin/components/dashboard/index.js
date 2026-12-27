import React, { useEffect, useState } from "react";
import PriceOverview from "./PriceOverview";
import OrderSourceCounter from "./OrderSourceCounter";
import Last7DaysOrderChart from "./Last7DaysOrderChart";
import { db } from "@/app/utils/firebase";
import { useSelector } from "react-redux";
import { selectUser } from "@/app/redux/slices/authSlice";

const DashBoard = () => {
  const [counter, setCounter] = useState(null);

  const user = useSelector(selectUser);

  // ==========================================
  // ORDER AMOUNT COUNTER
  // ==========================================

  useEffect(() => {
    const unsubscribe = db
      .collection("counters")
      .doc("orderAmmountSummery")
      .onSnapshot(
        (snapshot) => {
          setCounter(snapshot.exists ? snapshot.data() : null);
        },
        (error) => {
          console.error("Counter Error:", error);
        },
      );

    return () => unsubscribe();
  }, []);

  // ==========================================
  // DASHBOARD UI
  // ==========================================

  return (
    <main className="h-full overflow-y-auto">
      <div>
        <h1 className="mb-3 text-lg font-bold text-gray-700">
          Dashboard Overview
        </h1>
        <div className="w-full">
          <PriceOverview counter={counter} />
        </div>

        {user?.staff_role === "HR" && (
          <div className="mt-4 w-full">
            <OrderSourceCounter />
          </div>
        )}
        {user?.staff_role === "HR" && (
          <div className="my-5 w-full">
            <Last7DaysOrderChart />
          </div>
        )}

      </div>
    </main>
  );
};

export default DashBoard;
