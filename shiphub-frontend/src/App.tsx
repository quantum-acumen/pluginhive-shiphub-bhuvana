import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import OrderList from "./pages/orderList";
import OrderDetails from "./pages/orderDetails";

function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/" element={<Navigate to="/orders" />} />
                <Route path="/orders" element={<OrderList />} />
                <Route path="/orders/:id" element={<OrderDetails />} />
            </Routes>
        </BrowserRouter>
    );
}

export default App;