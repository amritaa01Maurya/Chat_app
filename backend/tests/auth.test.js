const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../server');

describe('Authentication API', () => {
  
  // close the database after tests finish
  afterAll(async () => {
    await mongoose.connection.close();
  });

  it('should return 400 Bad Request if password is missing', async () => {
    const response = await request(app)
        .post('/api/auth/login') 
        .send({ email: 'test@example.com' }); 
    
    expect(response.statusCode).toBe(400);
    
    expect(response.body).toHaveProperty('msg'); 
  });
});