
import React, { useState } from 'react';
import ReviewModal from '../components/ReviewModal';
import ReportModal from '../components/ReportModal';
import api, { errorMessage } from '../utils/api';
import { useLive } from '../utils/live';
import toast from '../utils/toast';

const MyRidesPage = () => {
    const [bookings, setBookings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    // State for Review Modal
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedBooking, setSelectedBooking] = useState(null);

    // State for Report Modal
    const [isReportModalOpen, setIsReportModalOpen] = useState(false);
    const [reportBooking, setReportBooking] = useState(null);

    const fetchBookings = async () => {
        try {
            const [bookingsRes, requestsRes] = await Promise.all([api.get('/bookings/my'), api.get('/rides/requests/my')]);

            // Seats booked on shared rides
            const normalizedBookings = bookingsRes.data.map((b) => {
                const date = new Date(b.ride.departureTime);
                const cancelled = b.status === 'CANCELLED' || b.ride.status === 'CANCELLED';
                const over = b.ride.status === 'COMPLETED' || date < new Date();
                return {
                    _id: b._id,
                    type: 'booking',
                    date,
                    displayDestination: b.ride.destination,
                    displayStart: b.ride.departureLocation,
                    driver: b.ride.driver,
                    status: cancelled ? 'cancelled' : over ? 'completed' : 'confirmed',
                    upcoming: !cancelled && !over,
                    canCancel: !cancelled && !over,
                    canReview: !cancelled && over && !b.reviewed && Boolean(b.ride.driver),
                    reviewed: b.reviewed,
                };
            });

            // Rides requested on the spot
            const normalizedRequests = requestsRes.data.map((r) => ({
                _id: r._id,
                type: 'request',
                date: new Date(r.createdAt),
                displayDestination: r.destination,
                displayStart: r.startLocation,
                driver: r.driver,
                status: r.status,
                upcoming: ['pending', 'accepted', 'in_progress'].includes(r.status),
                canReview: r.status === 'completed' && !r.reviewed && Boolean(r.driver),
                reviewed: r.reviewed,
            }));

            setBookings([...normalizedBookings, ...normalizedRequests].sort((x, y) => y.date - x.date));
            setError('');
        } catch (err) {
            setError(errorMessage(err, 'Failed to load your rides.'));
        } finally {
            setLoading(false);
        }
    };

    useLive(['bookings_changed', 'ride_updated'], fetchBookings, 20000);

    const handleCancelBooking = async (item) => {
        if (!window.confirm('Cancel your seat on this ride?')) return;
        try {
            toast((await api.put(`/bookings/${item._id}/cancel`)).data.message);
            fetchBookings();
        } catch (err) {
            toast(errorMessage(err, 'Failed to cancel the booking.'), 'error');
        }
    };

    // Review Handlers
    const handleOpenReview = (booking) => {
        setSelectedBooking(booking);
        setIsModalOpen(true);
    };

    const handleReviewSuccess = () => {
        toast('Review submitted successfully!');
        fetchBookings();
    };

    // Report Handlers
    const handleOpenReport = (booking) => {
        setReportBooking(booking);
        setIsReportModalOpen(true);
    };

    const handleReportSuccess = () => {
        toast('Report submitted successfully. We will investigate.');
    };

    // Block Handler
    const handleBlock = async (driverId, driverName) => {
        if (!window.confirm(`Are you sure you want to block ${driverName}? You will not be matched with each other again.`)) {
            return;
        }

        try {
            await api.post('/support/block', { userIdToBlock: driverId });
            toast(`Blocked ${driverName}. You can undo this in My Profile.`);
        } catch (err) {
            toast(errorMessage(err, 'Failed to block user'), 'error');
        }
    };

    // Tab State
    const [activeTab, setActiveTab] = useState('upcoming');

    // Filter Logic
    const filteredBookings = bookings.filter((ride) => ride.upcoming === (activeTab === 'upcoming'));

    return (
        <div className="max-w-7xl mx-auto animate-fade-in pb-12">
            <div className="mb-8 border-b border-gray-100 pb-4">
                <h1 className="text-3xl font-heading font-bold text-gray-900">
                    My Rides
                </h1>
                <p className="text-gray-500 mt-1">View your booking history and rate your rides.</p>
            </div>

            {/* Tab Navigation */}
            <div className="flex space-x-1 mb-6 bg-surface-100 p-1 rounded-xl w-fit">
                <button
                    onClick={() => setActiveTab('upcoming')}
                    className={`px-6 py-2.5 rounded-lg text-sm font-bold transition-all ${activeTab === 'upcoming'
                            ? 'bg-white text-brand-600 shadow-sm'
                            : 'text-gray-500 hover:text-gray-700 hover:bg-white/50'
                        }`}
                >
                    Upcoming
                </button>
                <button
                    onClick={() => setActiveTab('history')}
                    className={`px-6 py-2.5 rounded-lg text-sm font-bold transition-all ${activeTab === 'history'
                            ? 'bg-white text-brand-600 shadow-sm'
                            : 'text-gray-500 hover:text-gray-700 hover:bg-white/50'
                        }`}
                >
                    History
                </button>
            </div>


            {loading && (
                <div className="flex justify-center py-12">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-600"></div>
                </div>
            )}

            {error && (
                <div className="p-4 mb-6 bg-red-50 border-l-4 border-red-500 text-red-700 rounded-lg shadow-sm">
                    {error}
                </div>
            )}

            {!loading && !error && filteredBookings.length === 0 && (
                <div className="text-center py-24 bg-white rounded-xl border border-dashed border-gray-300">
                    <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-gray-50 mb-4">
                        <svg className="w-10 h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                    </div>
                    <p className="text-xl font-bold text-gray-900">No {activeTab} rides found</p>
                    <p className="text-gray-500 mt-2">
                        {activeTab === 'upcoming' ? "Book a ride to see it here!" : "Your completion history will appear here."}
                    </p>
                </div>
            )}

            <div className="space-y-4">
                {filteredBookings.map((item) => {
                    const departureDate = item.date;

                    return (
                        <div key={item._id} className="bg-white rounded-xl shadow-sm border border-surface-200 p-6 flex flex-col md:flex-row items-center transition-all hover:shadow-md">

                            {/* Date Block */}
                            <div className="flex flex-col items-center justify-center bg-surface-50 p-4 rounded-lg min-w-[100px] mb-4 md:mb-0 md:mr-6">
                                <span className="text-sm font-bold text-gray-500 uppercase tracking-widest">
                                    {departureDate.toLocaleDateString(undefined, { month: 'short' })}
                                </span>
                                <span className="text-3xl font-bold text-brand-600">
                                    {departureDate.getDate()}
                                </span>
                                <span className="text-xs text-gray-400 font-medium">
                                    {departureDate.toLocaleDateString(undefined, { weekday: 'short' })}
                                </span>
                            </div>

                            {/* Info Block */}
                            <div className="flex-1 text-center md:text-left w-full">
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-2">
                                    <h3 className="text-lg font-bold text-gray-900 font-heading">
                                        {item.displayDestination}
                                    </h3>
                                    <span className={`inline-block capitalize px-3 py-1 rounded-full text-xs font-bold mt-2 md:mt-0 w-fit mx-auto md:mx-0 ${['confirmed', 'completed', 'accepted', 'in_progress'].includes(item.status) ? 'bg-green-100 text-green-700' :
                                        item.status === 'cancelled' ? 'bg-red-100 text-red-700' :
                                            'bg-yellow-100 text-yellow-700'
                                        }`}>
                                        {item.status.replace('_', ' ')}
                                    </span>
                                </div>
                                <div className="text-gray-500 text-sm space-y-1">
                                    <p className="flex items-center justify-center md:justify-start">
                                        <span className="w-1.5 h-1.5 rounded-full bg-brand-400 mr-2"></span>
                                        From: {item.displayStart}
                                    </p>
                                    <p className="flex items-center justify-center md:justify-start">
                                        <span className="w-1.5 h-1.5 rounded-full bg-surface-400 mr-2"></span>
                                        Driver: <span className="font-semibold text-gray-700 ml-1">{item.driver?.name || (item.upcoming ? 'Waiting for a driver' : 'No driver')}</span>
                                    </p>
                                    {/* Action Links */}
                                    {item.driver && (
                                        <div className="flex items-center justify-center md:justify-start gap-3 mt-3">
                                            <button
                                                onClick={() => handleOpenReport(item)}
                                                className="flex items-center px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 rounded-md hover:bg-red-100 transition-colors"
                                            >
                                                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" className="w-3.5 h-3.5 mr-1.5">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                                                </svg>
                                                Report Issue
                                            </button>
                                            <button
                                                onClick={() => handleBlock(item.driver._id, item.driver.name)}
                                                className="flex items-center px-3 py-1.5 text-xs font-medium text-gray-600 bg-gray-100 rounded-md hover:bg-gray-200 hover:text-gray-900 transition-colors"
                                            >
                                                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" className="w-3.5 h-3.5 mr-1.5">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                                                </svg>
                                                Block Driver
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Action Block */}
                            <div className="mt-6 md:mt-0 md:ml-6 flex items-center">
                                {item.canReview && (
                                    <button
                                        onClick={() => handleOpenReview(item)}
                                        className="btn-outline px-6 py-2 text-sm border-brand-200 hover:bg-brand-50 hover:border-brand-300 text-brand-700"
                                    >
                                        <div className="flex items-center">
                                            <svg className="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg>
                                            Rate Driver
                                        </div>
                                    </button>
                                )}
                                {item.reviewed && <span className="text-xs font-semibold text-gray-600 bg-gray-100 px-3 py-1 rounded-md">Rated</span>}
                                {item.canCancel && (
                                    <button onClick={() => handleCancelBooking(item)} className="px-4 py-2 text-sm font-semibold text-red-700 border border-red-200 rounded-lg hover:bg-red-50 transition-colors">
                                        Cancel Booking
                                    </button>
                                )}
                            </div>
                        </div>
                    )
                })}
            </div>

            {/* Reusable Modal for Reviews */}
            {selectedBooking && (
                <ReviewModal
                    key={selectedBooking._id}
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                    booking={selectedBooking}
                    onSuccess={handleReviewSuccess}
                />
            )}

            {/* Reusable Modal for Reporting */}
            {reportBooking && (
                <ReportModal
                    key={reportBooking._id}
                    isOpen={isReportModalOpen}
                    onClose={() => setIsReportModalOpen(false)}
                    reportedUser={reportBooking.driver}
                    rideId={reportBooking._id}
                    onSuccess={handleReportSuccess}
                />
            )}
        </div>
    );
};

export default MyRidesPage;
