import axios from '../api/axios';

const API_URL = '/complaints/';

const createComplaint = async (complaintData) => {
    const response = await axios.post(API_URL, complaintData);
    return response.data;
};

const getMyComplaints = async () => {
    const response = await axios.get(API_URL + 'my');
    return response.data;
};

const getAllComplaints = async () => {
    const response = await axios.get(API_URL);
    return response.data;
};

const replyToComplaint = async (id, reply) => {
    const response = await axios.put(API_URL + id + '/reply', { reply });
    return response.data;
};

const deleteComplaint = async (id) => {
    const response = await axios.delete(API_URL + id);
    return response.data;
};

const complaintService = {
    createComplaint,
    getMyComplaints,
    getAllComplaints,
    replyToComplaint,
    deleteComplaint
};

export default complaintService;
