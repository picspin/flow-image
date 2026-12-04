# syntax=docker/dockerfile:1
# P5: native arm64 OpenFOAM 2412 reference stack for Apple Silicon hosts.
ARG OPENFOAM_IMAGE=opencfd/openfoam-default:2412
FROM ${OPENFOAM_IMAGE}

USER root
ENV DEBIAN_FRONTEND=noninteractive

# PyVista owns the portable surface artifact (.vtp) for the straight-tube case.
# It is installed from vendored arm64 cp312 wheels (see container/p5/wheels) so
# the build is reproducible and does not depend on the container's network
# reaching files.pythonhosted.org, which timed out on the 99 MB vtk wheel.
COPY container/p5/wheels /tmp/flowline-wheels
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3-pip python3-venv ca-certificates \
 && python3 -m venv /opt/flowline/venv \
 && /opt/flowline/venv/bin/pip install --no-cache-dir --no-index --find-links /tmp/flowline-wheels \
      "numpy>=1.26,<3" "vtk>=9.5,<9.8" "scooby>=0.5.1" pyvista==0.46.4 \
 && rm -rf /tmp/flowline-wheels /var/lib/apt/lists/*
ENV PATH="/opt/flowline/venv/bin:${PATH}"

WORKDIR /work
COPY container/p5/entrypoint.sh /usr/local/bin/flowline-cfd
COPY container/p5/case /opt/flowline/case
RUN chmod +x /usr/local/bin/flowline-cfd

ENTRYPOINT ["/usr/local/bin/flowline-cfd"]
