import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ScrollToTop, SiteLayout } from "@/components/layout";
import { queryClient } from "@/lib/api";
import { Book, BookingStatus, FindBooking } from "@/pages/booking";
import Home from "@/pages/home";
import { About, Contact, Events, Facilities, Gallery, HallDetail, Halls, NotFound } from "@/pages/site";
import "./index.css";

const Admin = lazy(() => import("@/admin/app"));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/admin/*" element={<Suspense fallback={null}><Admin /></Suspense>} />
          <Route element={<SiteLayout />}>
            <Route index element={<Home />} />
            <Route path="halls" element={<Halls />} />
            <Route path="halls/:slug" element={<HallDetail />} />
            <Route path="gallery" element={<Gallery />} />
            <Route path="events" element={<Events />} />
            <Route path="facilities" element={<Facilities />} />
            <Route path="about" element={<About />} />
            <Route path="contact" element={<Contact />} />
            <Route path="book" element={<Book />} />
            <Route path="booking/:reference" element={<BookingStatus />} />
            <Route path="find-booking" element={<FindBooking />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
