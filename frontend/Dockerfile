FROM nginx:stable-alpine-slim
RUN rm -f /etc/nginx/conf.d/*
COPY frontend.conf /etc/nginx/conf.d/
COPY *.html /var/www/blog/
COPY css /var/www/blog/css
COPY js /var/www/blog/js
COPY assets /var/www/blog/assets
COPY vendor /var/www/blog/vendor
