FROM node:22-alpine

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .
ENV PGSSLROOTCERT=/app/certs/ap-south-1-bundle.pem

EXPOSE 3000

CMD ["npm", "start"]